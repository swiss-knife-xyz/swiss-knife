import { keccak256, type Hex } from "viem";
import { STORAGE_JOURNAL_TRACER } from "./journalTracer";
import {
  MAX_STORAGE_TRACE_BYTES,
  traceObject,
  type StorageTraceRpc,
  type StorageTransactionDocument,
} from "./transaction";

export interface StorageJournal {
  version: 1;
  transactionHash: Hex;
  blockHash: Hex;
  completeness: "complete" | "partial";
  steps: number;
  frames: JournalFrame[];
  writes: JournalWrite[];
  hashes: JournalHash[];
  notes: string[];
}
export interface JournalFrame {
  id: number;
  parent: number | null;
  type: string;
  code: Hex;
  storage: Hex;
  runtime?: Hex;
  error: boolean;
  rolledBack: boolean;
}
export interface JournalWrite {
  order: number;
  frame: number;
  space: "persistent" | "transient";
  address: Hex;
  slot: Hex;
  before?: Hex;
  after: Hex;
  pc: number;
  outcome: "retained" | "rolled-back";
  noOp?: boolean;
  restored?: boolean;
}
export interface JournalHash {
  order: number;
  frame: number;
  address: Hex;
  input: Hex;
  hash: Hex;
  rolledBack: boolean;
}
const ADDRESS = /^0x[\da-f]{40}$/i;
const WORD = /^0x[\da-f]{64}$/i;
const TYPES = new Set([
  "CALL",
  "STATICCALL",
  "DELEGATECALL",
  "CALLCODE",
  "CREATE",
  "CREATE2",
  "SELFDESTRUCT",
]);
function hex(value: unknown, pattern: RegExp): Hex {
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Invalid journal bytes.");
  return value.toLowerCase() as Hex;
}
function integer(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > max
  )
    throw new Error("Invalid journal index.");
  return value;
}
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max)
    throw new Error("Journal exceeds collection limit.");
  return value;
}

export function normalizeStorageJournal(
  value: unknown,
  document: StorageTransactionDocument
): StorageJournal {
  const input = traceObject(value);
  if (
    input.version !== 1 ||
    typeof input.partial !== "boolean" ||
    hex(input.transactionHash, WORD) !== document.transactionHash ||
    hex(input.blockHash, WORD) !== document.block.hash ||
    BigInt(integer(input.transactionIndex)) !==
      BigInt(document.transactionIndex)
  )
    throw new Error("Storage journal identity mismatch.");
  const steps = integer(input.steps);
  let partial = input.partial;
  const notes: string[] = [];
  const frames: JournalFrame[] = [];
  let codeBytes = 0;
  for (const [id, raw] of list(input.frames, 4096).entries()) {
    const f = traceObject(raw);
    if (
      f.id !== id ||
      !TYPES.has(String(f.type)) ||
      typeof f.error !== "boolean" ||
      (id === 0
        ? f.parent !== null
        : typeof f.parent !== "number" ||
          f.parent < 0 ||
          f.parent >= id ||
          !Number.isInteger(f.parent))
    )
      throw new Error("Invalid journal frame tree.");
    const parent = id === 0 ? null : (f.parent as number);
    const runtime =
      f.runtime == null ? undefined : hex(f.runtime, /^0x(?:[\da-f]{2})*$/i);
    codeBytes += runtime ? (runtime.length - 2) / 2 : 0;
    if ((runtime && runtime.length > 98306) || codeBytes > 524288)
      throw new Error("Journal exceeds code limit.");
    frames.push({
      id,
      parent,
      type: String(f.type),
      code: hex(f.code, ADDRESS),
      storage: hex(f.storage, ADDRESS),
      runtime,
      error: f.error,
      rolledBack: f.error || (parent !== null && frames[parent].rolledBack),
    });
  }
  if (!frames.length || frames[0].error !== (document.status === "reverted"))
    throw new Error("Journal execution status disagrees with receipt.");
  function frame(raw: Record<string, unknown>) {
    const id = integer(raw.frame, frames.length - 1);
    if (hex(raw.address, ADDRESS) !== frames[id].storage)
      throw new Error("Journal storage owner mismatch.");
    return frames[id];
  }
  let lastOrder = 0;
  const writes = list(input.writes, 8192).map((raw) => {
    const w = traceObject(raw),
      f = frame(w);
    const order = integer(w.order, steps);
    if (
      order <= lastOrder ||
      !["persistent", "transient"].includes(String(w.space))
    )
      throw new Error("Invalid journal write order.");
    lastOrder = order;
    const before = w.before === null ? undefined : hex(w.before, WORD);
    const after = hex(w.after, WORD);
    if (w.space === "persistent" && !before)
      throw new Error("Persistent write is missing its prior word.");
    return {
      order,
      frame: f.id,
      space: w.space,
      address: f.storage,
      slot: hex(w.slot, WORD),
      before,
      after,
      pc: integer(w.pc),
      outcome: f.rolledBack ? "rolled-back" : "retained",
      noOp: before === undefined ? undefined : before === after,
    } as JournalWrite;
  });
  let memory = 0;
  lastOrder = 0;
  const hashes = list(input.hashes, 8192).map((raw) => {
    const h = traceObject(raw),
      f = frame(h),
      order = integer(h.order, steps);
    const bytes = hex(h.input, /^0x(?:[\da-f]{2})*$/i);
    memory += (bytes.length - 2) / 2;
    if (order <= lastOrder || bytes.length > 8194 || memory > 262144)
      throw new Error("Journal exceeds preimage limit.");
    lastOrder = order;
    return {
      order,
      frame: f.id,
      address: f.storage,
      input: bytes,
      hash: keccak256(bytes),
      rolledBack: f.rolledBack,
    };
  });
  const groups = new Map<string, JournalWrite[]>();
  for (const write of writes)
    if (write.space === "persistent" && write.outcome === "retained") {
      const key = `${write.address}:${write.slot}`;
      const group = groups.get(key) ?? [];
      group.push(write);
      groups.set(key, group);
    }
  const final = new Map(
    document.changes.map((change) => [
      `${change.address}:${change.slot}`,
      change,
    ])
  );
  for (const [key, group] of groups) {
    const first = group[0],
      last = group.at(-1)!;
    const diff = final.get(key);
    if (!diff && first.before === last.after)
      for (const write of group) write.restored = !write.noOp;
    if (
      diff
        ? diff.before !== first.before || diff.after !== last.after
        : first.before !== last.after
    )
      partial = true;
  }
  // Account deletion/creation and protocol transitions can change storage without
  // SSTORE. Preserve the authoritative diff rather than inventing write events.
  for (const key of final.keys()) if (!groups.has(key)) partial = true;
  if (partial)
    notes.push(
      "Detailed evidence is partial or does not fully reconcile with the committed diff. The committed diff remains authoritative."
    );
  notes.push(
    "Transient writes are trace-only and do not enter persistent slot history. Rolled-back hashes are observed attempts, not committed mapping entries."
  );
  return {
    version: 1,
    transactionHash: document.transactionHash,
    blockHash: document.block.hash,
    completeness: partial ? "partial" : "complete",
    steps,
    frames,
    writes,
    hashes,
    notes,
  };
}

export async function collectStorageJournal(
  document: StorageTransactionDocument,
  rpc: StorageTraceRpc
): Promise<StorageJournal> {
  const chain = await rpc("eth_chainId", [], 1024);
  if (
    typeof chain !== "string" ||
    !/^0x[\da-f]+$/i.test(chain) ||
    BigInt(chain) !== BigInt(document.chainId)
  )
    throw new Error("Storage journal chain mismatch.");
  // Preserve the successful committed diff if the optional detailed method fails.
  const raw = await rpc(
    "debug_traceTransaction",
    [
      document.transactionHash,
      { tracer: STORAGE_JOURNAL_TRACER, timeout: "20s" },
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
  if (block.hash !== document.block.hash)
    throw new Error("Storage journal block changed. Reload the transaction.");
  return normalizeStorageJournal(raw, document);
}
