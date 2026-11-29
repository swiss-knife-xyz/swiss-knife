import type { Hex } from "viem";
import {
  slotHex,
  type StorageLayout,
  type StorageLocation,
  type StorageValue,
} from "./model";
import { transactionMappingKeys } from "./transactionHints";
import { decodeStorageValue } from "./decode";

/** A transaction boundary is different from the end-of-block snapshot. Never
 * fill missing boundary words using eth_getStorageAt(blockNumber). */
export interface StorageTransactionDocument {
  version: 1;
  source: "geth-prestate-diff";
  chainId: number;
  transactionHash: Hex;
  block: { number: string; hash: Hex; parentHash: Hex };
  transactionIndex: string;
  status: "success" | "reverted";
  changes: StorageSlotChange[];
  /** Code fields are present only when supplied by the diff tracer. */
  accounts: {
    address: Hex;
    beforeCode?: Hex;
    afterCode?: Hex;
    lifecycle: "existing" | "created" | "deleted";
  }[];
  /** Candidate keys from identity-checked input and receipt logs, never slot labels. */
  mappingKeys?: Hex[];
  completeness: "provider-diff";
  warnings: string[];
}
export interface StorageSlotChange {
  address: Hex;
  slot: Hex;
  before: Hex;
  after: Hex;
}
export type StorageTraceRpc = (
  method: string,
  params: unknown[],
  maxBytes: number
) => Promise<unknown>;
export const MAX_STORAGE_TRACE_BYTES = 8 * 1024 * 1024;
export const MAX_STORAGE_CHANGES = 16384;
const HASH = /^0x[\da-f]{64}$/i;
const ADDRESS = /^0x[\da-f]{40}$/i;
const WORD = /^0x[\da-f]{1,64}$/i;
export function traceObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid storage trace response.");
  return value as Record<string, unknown>;
}
function checkedHex(value: unknown, pattern: RegExp): Hex {
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Invalid storage trace identity or word.");
  return value.toLowerCase() as Hex;
}
function quantity(value: unknown): bigint {
  return BigInt(checkedHex(value, WORD));
}
function code(value: unknown): Hex | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    value.length > 2 * 49152 + 2 ||
    !/^0x(?:[\da-f]{2})*$/i.test(value)
  )
    throw new Error("Invalid storage trace code.");
  return value.toLowerCase() as Hex;
}
function accounts(value: unknown) {
  const entries = Object.entries(traceObject(value));
  if (entries.length > 4096)
    throw new Error("Storage trace exceeds 4,096 accounts.");
  const result = new Map<Hex, { storage: Map<Hex, Hex>; code?: Hex }>();
  let slots = 0;
  for (const [rawAddress, rawAccount] of entries) {
    const address = checkedHex(rawAddress, ADDRESS);
    if (result.has(address))
      throw new Error("Duplicate storage trace account.");
    const account = traceObject(rawAccount);
    const storage = new Map<Hex, Hex>();
    for (const [rawSlot, value] of Object.entries(
      account.storage === undefined ? {} : traceObject(account.storage)
    )) {
      if (++slots > MAX_STORAGE_CHANGES)
        throw new Error("Storage trace exceeds the slot limit.");
      const slot = slotHex(quantity(rawSlot));
      if (storage.has(slot)) throw new Error("Duplicate storage trace slot.");
      storage.set(slot, slotHex(quantity(value)));
    }
    result.set(address, { storage, code: code(account.code) });
  }
  return result;
}

/** Bounded Geth normal-mode prestate, distinct from its diffMode zero semantics. */
export interface StoragePrestateWitness {
  version: 1;
  source: "geth-prestate";
  chainId: number;
  transactionHash: Hex;
  blockHash: Hex;
  transactionIndex: string;
  accounts: { address: Hex; code?: Hex; storage: Record<string, Hex> }[];
}
export function normalizeStoragePrestate(
  value: unknown,
  document: StorageTransactionDocument
): StoragePrestateWitness {
  return {
    version: 1,
    source: "geth-prestate",
    chainId: document.chainId,
    transactionHash: document.transactionHash,
    blockHash: document.block.hash,
    transactionIndex: document.transactionIndex,
    accounts: [...accounts(value)].map(([address, account]) => ({
      address,
      code: account.code,
      storage: Object.fromEntries(account.storage),
    })),
  };
}
export async function collectStoragePrestate(
  document: StorageTransactionDocument,
  rpc: StorageTraceRpc
): Promise<StoragePrestateWitness> {
  if (quantity(await rpc("eth_chainId", [], 1024)) !== BigInt(document.chainId))
    throw new Error("Storage prestate chain mismatch.");
  const raw = await rpc(
    "debug_traceTransaction",
    [
      document.transactionHash,
      {
        tracer: "prestateTracer",
        timeout: "20s",
        tracerConfig: { diffMode: false },
      },
    ],
    MAX_STORAGE_TRACE_BYTES
  );
  const block = traceObject(
    await rpc(
      "eth_getBlockByNumber",
      [`0x${BigInt(document.block.number).toString(16)}`, false],
      2 * 1024 * 1024
    )
  );
  const receipt = traceObject(
    await rpc(
      "eth_getTransactionReceipt",
      [document.transactionHash],
      1024 * 1024
    )
  );
  if (
    checkedHex(block.hash, HASH) !== document.block.hash ||
    checkedHex(receipt.blockHash, HASH) !== document.block.hash ||
    checkedHex(receipt.transactionHash, HASH) !== document.transactionHash ||
    quantity(receipt.transactionIndex).toString() !== document.transactionIndex
  )
    throw new Error(
      "Storage prestate transaction moved. Reload its committed diff."
    );
  return normalizeStoragePrestate(raw, document);
}

/** Geth diffMode semantics ONLY: an omitted side of a changed slot is zero.
 * No such assumption is made for generic partial traces or imported opcode data. */
export function normalizePrestateDiff(
  value: unknown
): Pick<StorageTransactionDocument, "changes" | "accounts"> {
  const diff = traceObject(value);
  const pre = accounts(diff.pre),
    post = accounts(diff.post);
  const changes: StorageSlotChange[] = [];
  const accountRows: StorageTransactionDocument["accounts"] = [];
  for (const address of new Set([...pre.keys(), ...post.keys()])) {
    const before = pre.get(address),
      after = post.get(address);
    accountRows.push({
      address,
      beforeCode: before?.code,
      afterCode: after?.code,
      lifecycle: !before ? "created" : !after ? "deleted" : "existing",
    });
    for (const slot of new Set([
      ...(before?.storage.keys() ?? []),
      ...(after?.storage.keys() ?? []),
    ])) {
      const oldWord = before?.storage.get(slot) ?? slotHex(0n);
      const newWord = after?.storage.get(slot) ?? slotHex(0n);
      if (oldWord === newWord) continue;
      if (changes.length >= MAX_STORAGE_CHANGES)
        throw new Error("Storage trace exceeds the slot limit.");
      changes.push({ address, slot, before: oldWord, after: newWord });
    }
  }
  return { changes, accounts: accountRows };
}

/** Fixed requests; rpc is either a fixed server provider or the saved browser
 * transport. Block/receipt are rechecked after tracing to reject mixed forks. */
export async function collectStorageTransaction(
  chainId: number,
  hash: string,
  rpc: StorageTraceRpc
): Promise<StorageTransactionDocument> {
  if (!Number.isSafeInteger(chainId) || chainId <= 0)
    throw new Error("Invalid chain ID.");
  const transactionHash = checkedHex(hash, HASH);
  if (quantity(await rpc("eth_chainId", [], 1024)) !== BigInt(chainId))
    throw new Error("Storage tracing RPC chain mismatch.");
  const receipt = traceObject(
    await rpc("eth_getTransactionReceipt", [transactionHash], 1024 * 1024)
  );
  if (checkedHex(receipt.transactionHash, HASH) !== transactionHash)
    throw new Error("Storage trace transaction mismatch.");
  const blockHash = checkedHex(receipt.blockHash, HASH);
  const number = quantity(receipt.blockNumber),
    index = quantity(receipt.transactionIndex);
  if (receipt.status !== "0x0" && receipt.status !== "0x1")
    throw new Error("Storage trace receipt has no execution status.");
  const blockTag = `0x${number.toString(16)}`;
  const block = traceObject(
    await rpc("eth_getBlockByNumber", [blockTag, false], 2 * 1024 * 1024)
  );
  if (
    checkedHex(block.hash, HASH) !== blockHash ||
    quantity(block.number) !== number
  )
    throw new Error("Storage trace block changed. Retry.");
  if (
    !Array.isArray(block.transactions) ||
    block.transactions.length > 50000 ||
    index >= BigInt(block.transactions.length) ||
    checkedHex(block.transactions[Number(index)], HASH) !== transactionHash
  )
    throw new Error("Storage trace transaction position mismatch.");
  const diff = normalizePrestateDiff(
    await rpc(
      "debug_traceTransaction",
      [
        transactionHash,
        {
          tracer: "prestateTracer",
          timeout: "20s",
          tracerConfig: { diffMode: true },
        },
      ],
      MAX_STORAGE_TRACE_BYTES
    )
  );
  let transaction: unknown;
  try {
    const tx = traceObject(
      await rpc("eth_getTransactionByHash", [transactionHash], 1024 * 1024)
    );
    if (
      checkedHex(tx.hash, HASH) === transactionHash &&
      checkedHex(tx.blockHash, HASH) === blockHash &&
      quantity(tx.transactionIndex) === index
    )
      transaction = tx;
  } catch {
    // Metadata is optional; lack of key hints must not discard a committed diff.
  }
  const mappingKeys = transactionMappingKeys(transaction, receipt);
  const finalBlock = traceObject(
    await rpc("eth_getBlockByNumber", [blockTag, false], 2 * 1024 * 1024)
  );
  const finalReceipt = traceObject(
    await rpc("eth_getTransactionReceipt", [transactionHash], 1024 * 1024)
  );
  if (
    checkedHex(finalBlock.hash, HASH) !== blockHash ||
    checkedHex(finalReceipt.blockHash, HASH) !== blockHash ||
    quantity(finalReceipt.transactionIndex) !== index ||
    finalReceipt.status !== receipt.status
  )
    throw new Error("Storage trace reorganized while loading. Retry.");
  if (receipt.status === "0x0" && diff.changes.length)
    throw new Error("Reverted transaction returned committed storage changes.");
  return {
    version: 1,
    source: "geth-prestate-diff",
    chainId,
    transactionHash,
    block: {
      number: number.toString(),
      hash: blockHash,
      parentHash: checkedHex(block.parentHash, HASH),
    },
    transactionIndex: index.toString(),
    status: receipt.status === "0x1" ? "success" : "reverted",
    ...diff,
    mappingKeys,
    completeness: "provider-diff",
    warnings: [
      "Committed persistent storage changes only. Unchanged, restored, reverted and transient write attempts are not included.",
      "Layouts must be associated with code at this transaction boundary; block-end layouts may differ.",
    ],
  };
}

/** Decode only words actually evidenced on the requested transaction side.
 * Missing dependencies remain unavailable, never borrowed from block state. */
export async function decodeTransactionLocation(
  document: StorageTransactionDocument,
  address: string,
  side: "before" | "after",
  layout: StorageLayout,
  location: StorageLocation
): Promise<StorageValue> {
  const words = new Map(
    document.changes
      .filter((c) => c.address.toLowerCase() === address.toLowerCase())
      .map((c) => [c.slot, c[side]])
  );
  return decodeStorageValue(layout, location, async (slot) => {
    const word = words.get(slotHex(slot));
    if (!word)
      throw new Error(
        "This transaction diff does not contain a required word. Exact boundary decoding is unavailable."
      );
    return word;
  });
}
