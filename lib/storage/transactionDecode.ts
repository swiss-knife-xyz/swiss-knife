import type { Hex } from "viem";
import { getEIP1967StorageSlot } from "@/lib/storageSlots";
import {
  hasDelegateCall,
  wordAddress,
  implementationStorageSlot,
  LEGACY_IMPLEMENTATION_SLOT,
} from "./proxy";
import {
  slotHex,
  type LayoutArtifact,
  type StorageScope,
  type StorageValue,
} from "./model";
import { decodeStorageValue } from "./decode";
import { storageLocationsAtSlot } from "./interpret";
import { recoverObservedStoragePaths } from "./preimages";
import { matchTransactionMappingPaths } from "./transactionKeys";
import type { StorageJournal } from "./journal";
import type {
  StoragePrestateWitness,
  StorageTransactionDocument,
  StorageSlotChange,
} from "./transaction";

export interface TransactionFieldInterpretation {
  label: string;
  scope: string;
  provenance: string;
  offset: number;
  type: string;
  value?: StorageValue;
  unavailable?: string;
}
export interface TransactionDecodedSide {
  side: "before" | "after";
  contexts: { address: Hex; runtime: Hex; role: "owner" | "implementation" }[];
  fields: TransactionFieldInterpretation[];
  notes: string[];
  needsWitness: boolean;
}
export type TransactionLayoutResolver = (
  address: Hex,
  runtime: Hex,
  signal: AbortSignal
) => Promise<LayoutArtifact>;

/** Exact words only: an absent touched-word witness is unknown, not zero. */
export function transactionBoundaryWord(
  document: StorageTransactionDocument,
  witness: StoragePrestateWitness | undefined,
  address: string,
  slot: bigint,
  side: "before" | "after"
): Hex {
  const key = slotHex(slot);
  const change = document.changes.find(
    (c) => c.address === address && c.slot === key
  );
  if (change) return change[side];
  const word = witness?.accounts.find((a) => a.address === address)?.storage[
    key
  ];
  if (!word)
    throw new Error("A required transaction-boundary word was not collected.");
  return word;
}
function boundaryCode(
  document: StorageTransactionDocument,
  witness: StoragePrestateWitness | undefined,
  address: Hex,
  side: "before" | "after"
): Hex | undefined {
  const changed = document.accounts.find((a) => a.address === address);
  const initial =
    changed?.beforeCode ??
    witness?.accounts.find((a) => a.address === address)?.code;
  if (side === "before")
    return changed?.lifecycle === "created" ? "0x" : initial;
  if (changed?.lifecycle === "deleted") return "0x";
  return changed?.afterCode ?? initial;
}
export function validateTransactionWitness(
  document: StorageTransactionDocument,
  witness?: StoragePrestateWitness
) {
  if (
    witness &&
    (witness.version !== 1 ||
      witness.source !== "geth-prestate" ||
      witness.chainId !== document.chainId ||
      witness.transactionHash !== document.transactionHash ||
      witness.blockHash !== document.block.hash ||
      witness.transactionIndex !== document.transactionIndex)
  )
    throw new Error("Transaction prestate identity mismatch.");
  const changedAccounts = new Map(document.accounts.map((a) => [a.address, a]));
  const initialAccounts = new Map(
    witness?.accounts.map((a) => [a.address, a]) ?? []
  );
  for (const account of witness?.accounts ?? []) {
    const changed = changedAccounts.get(account.address);
    if (
      account.code &&
      changed?.beforeCode &&
      account.code !== changed.beforeCode
    )
      throw new Error(
        "Transaction prestate code disagrees with the committed diff."
      );
  }
  for (const change of document.changes) {
    const word = initialAccounts.get(change.address)?.storage[change.slot];
    if (word && word !== change.before)
      throw new Error(
        "Transaction prestate word disagrees with the committed diff."
      );
  }
}
export async function decodeTransactionSide(options: {
  document: StorageTransactionDocument;
  change: StorageSlotChange;
  side: "before" | "after";
  witness?: StoragePrestateWitness;
  journal?: StorageJournal;
  signal: AbortSignal;
  layoutResolver: TransactionLayoutResolver;
  manualScopes?: StorageScope[];
}): Promise<TransactionDecodedSide> {
  const { document, change, side, witness, journal, signal } = options;
  validateTransactionWitness(document, witness);
  if (
    !document.changes.some(
      (c) =>
        c.address === change.address &&
        c.slot === change.slot &&
        c.before === change.before &&
        c.after === change.after
    )
  )
    throw new Error("Selected slot is outside this transaction diff.");
  if (
    journal &&
    (journal.transactionHash !== document.transactionHash ||
      journal.blockHash !== document.block.hash)
  )
    throw new Error("Transaction journal identity mismatch.");
  const result: TransactionDecodedSide = {
    side,
    contexts: [],
    fields: [],
    notes: [],
    needsWitness: false,
  };
  const changedWords = new Map(
    document.changes
      .filter((c) => c.address === change.address)
      .map((c) => [c.slot, c[side]])
  );
  const touched = witness?.accounts.find(
    (a) => a.address === change.address
  )?.storage;
  const read = async (slot: bigint): Promise<Hex> => {
    const key = slotHex(slot),
      word = changedWords.get(key) ?? touched?.[key];
    if (!word)
      throw new Error(
        "A required transaction-boundary word was not collected."
      );
    return word;
  };
  const own = boundaryCode(document, witness, change.address, side);
  if (!own) {
    result.needsWitness = !witness;
    result.notes.push("Code at this transaction boundary is unavailable.");
  } else if (own === "0x")
    result.notes.push(
      "No executable runtime was present for this account at this boundary."
    );
  else
    result.contexts.push({
      address: change.address,
      runtime: own,
      role: "owner",
    });
  let current = own,
    codeAddress = change.address;
  const visited = new Set<string>([codeAddress]);
  for (let depth = 0; current && current !== "0x" && depth < 8; depth++) {
    signal.throwIfAborted();
    if (/^0xef0100/i.test(current)) {
      result.notes.push("EIP-7702 boundary code resolution is unsupported.");
      break;
    }
    const minimal =
      /^0x363d3d373d3d3d363d73([\da-f]{40})5af43d82803e903d91602b57fd5bf3$/i.exec(
        current
      );
    let target: string | undefined;
    if (minimal) target = `0x${minimal[1]}`.toLowerCase();
    else if (hasDelegateCall(current)) {
      // Avoid mistaking an implementation's library calls for another owner pointer.
      if (
        depth > 0 &&
        implementationStorageSlot(current) !== LEGACY_IMPLEMENTATION_SLOT &&
        !current.includes(getEIP1967StorageSlot("implementation").toString(16))
      )
        break;
      try {
        target = wordAddress(await read(implementationStorageSlot(current)));
        if (!target) {
          const beacon = wordAddress(
            await read(getEIP1967StorageSlot("beacon"))
          );
          if (beacon)
            result.notes.push(
              "Beacon implementation return data is not established at both transaction boundaries. Its executed write frames remain independently decodable."
            );
        }
      } catch {
        result.needsWitness = !witness;
        result.notes.push(
          "Forwarding pointers are unavailable in the collected boundary evidence."
        );
      }
    }
    if (!target) break;
    if (visited.has(target)) {
      result.notes.push("Boundary proxy loop detected.");
      break;
    }
    visited.add(target);
    codeAddress = target as Hex;
    current = boundaryCode(document, witness, codeAddress, side);
    if (!current || current === "0x") {
      result.needsWitness = !witness;
      result.notes.push(
        `Implementation runtime ${codeAddress} is unresolved at this boundary.`
      );
      break;
    }
    result.contexts.push({
      address: codeAddress,
      runtime: current,
      role: "implementation",
    });
  }
  const scopes: {
    scope: StorageScope;
    context?: TransactionDecodedSide["contexts"][number];
  }[] = [];
  if (options.manualScopes)
    scopes.push(...options.manualScopes.map((scope) => ({ scope })));
  else
    for (const context of result.contexts) {
      try {
        const artifact = await options.layoutResolver(
          context.address,
          context.runtime,
          signal
        );
        if (
          artifact.chainId !== document.chainId ||
          artifact.address.toLowerCase() !== context.address ||
          artifact.runtimeBytecode !== context.runtime
        )
          throw new Error("Layout code association mismatch.");
        scopes.push(...artifact.scopes.map((scope) => ({ scope, context })));
      } catch {
        signal.throwIfAborted();
        result.notes.push(
          `No code-associated layout is available for ${context.role} ${context.address}.`
        );
      }
    }
  for (const { scope, context } of scopes) {
    signal.throwIfAborted();
    const hashes =
      journal && context
        ? {
            ...journal,
            hashes: journal.hashes.filter(
              (h) =>
                h.address === change.address &&
                journal.frames[h.frame]?.code === context.address &&
                journal.frames[h.frame]?.runtime === context.runtime
            ),
          }
        : journal;
    const paths = hashes
      ? await recoverObservedStoragePaths(scope, hashes, change.address)
      : [];
    const locations = await storageLocationsAtSlot(scope, BigInt(change.slot), [
      ...paths.map((p) => p.location),
      ...(await matchTransactionMappingPaths(
        scope,
        document.mappingKeys ?? [],
        BigInt(change.slot)
      )),
    ]);
    for (const location of locations) {
      const field: TransactionFieldInterpretation = {
        label: location.label,
        scope: `${context?.role ?? "manual"}:${context?.address ?? change.address}:${scope.id}`,
        provenance: scope.provenance,
        offset: location.offset,
        type: scope.layout.types[location.type].label,
      };
      try {
        field.value = await decodeStorageValue(scope.layout, location, read);
      } catch {
        field.unavailable =
          "Required boundary words or supported decoding are unavailable.";
        result.needsWitness ||= !witness;
      }
      result.fields.push(field);
      if (result.fields.length >= 64) break;
    }
    if (result.fields.length >= 64) {
      result.notes.push("Interpretations are limited to 64 fields per side.");
      break;
    }
  }
  if (!result.fields.length)
    result.notes.push(
      "This word has no supported declared path in the available boundary layouts/preimages. Its raw value is retained."
    );
  return result;
}
