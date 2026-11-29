import { decodeAbiParameters, concatHex, keccak256, type Hex } from "viem";
import { childLocation, mappingKeyHex, rootLocation } from "./access";
import {
  slotHex,
  uint256,
  type StorageScope,
  type StorageLocation,
  type StorageType,
} from "./model";
import type { StorageJournal } from "./journal";

export interface ObservedStoragePath {
  scope: string;
  location: StorageLocation;
  provenance: "trace-preimage";
  order: number;
  frame: number;
  rolledBack: boolean;
}
/** Recover only a canonical key of the declared type. Re-encoding below must
 * reproduce the entire captured preimage and resulting physical slot. */
export function keyValue(type: StorageType, encoded: Hex): string | undefined {
  try {
    if (type.label === "string")
      return new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(encoded.slice(2).match(/.{2}/g) ?? [], (h) =>
          parseInt(h, 16)
        )
      );
    if (type.label === "bytes") return encoded;
    const label = type.label.startsWith("contract ")
      ? "address"
      : type.label.startsWith("enum ")
        ? `uint${Number(type.numberOfBytes) * 8}`
        : type.label;
    if (
      !/^(?:address|bool|u?int(?:[0-9]+)?|bytes(?:[1-9]|[12][0-9]|3[0-2]))$/.test(
        label
      ) ||
      encoded.length !== 66
    )
      return;
    const [value] = decodeAbiParameters([{ type: label }], encoded);
    return String(value);
  } catch {
    return;
  }
}

/** Bounded search through declared structs and captured nested mapping hashes.
 * Arrays still require an explicit index; this never guesses address-shaped keys. */
export async function recoverObservedStoragePaths(
  scope: StorageScope,
  journal: StorageJournal,
  address: string
): Promise<ObservedStoragePath[]> {
  const hashes = journal.hashes.filter(
    (h) => h.address === address.toLowerCase()
  );
  const byParent = new Map<string, typeof hashes>();
  for (const hash of hashes) {
    if (hash.input.length < 66) continue;
    const suffix = hash.input.slice(-64);
    const group = byParent.get(suffix) ?? [];
    group.push(hash);
    byParent.set(suffix, group);
  }
  const results: ObservedStoragePath[] = [];
  const queue = scope.layout.storage.map((_, i) =>
    rootLocation(scope.layout, i, uint256(scope.root))
  );
  let visited = 0;
  const noRead = async (): Promise<Hex> => {
    throw new Error("Preimage discovery does not read snapshot state.");
  };
  while (queue.length && visited++ < 16384 && results.length < 2048) {
    const parent = queue.shift()!;
    if (parent.path.length >= 32) continue;
    const type = scope.layout.types[parent.type];
    if (type.members) {
      for (let i = 0; i < type.members.length && queue.length < 16384; i++)
        queue.push(
          await childLocation(
            scope.layout,
            parent,
            { kind: "member", index: i },
            noRead
          )
        );
    } else if (type.encoding === "mapping" && type.key) {
      let keyType = scope.layout.types[type.key];
      let depth = 0;
      while (keyType.underlying && depth++ < 64)
        keyType = scope.layout.types[keyType.underlying];
      for (const hash of byParent.get(slotHex(parent.slot).slice(2)) ?? []) {
        const encoded = `0x${hash.input.slice(2, -64)}` as Hex;
        const key = keyValue(keyType, encoded);
        if (key === undefined) continue;
        let canonical: Hex;
        try {
          canonical = concatHex([
            mappingKeyHex(keyType, key),
            slotHex(parent.slot),
          ]);
        } catch {
          continue;
        }
        if (canonical !== hash.input || keccak256(canonical) !== hash.hash)
          continue;
        const location = await childLocation(
          scope.layout,
          parent,
          { kind: "key", key },
          noRead
        );
        if (slotHex(location.slot) !== hash.hash) continue;
        results.push({
          scope: scope.id,
          location,
          provenance: "trace-preimage",
          order: hash.order,
          frame: hash.frame,
          rolledBack: hash.rolledBack,
        });
        if (queue.length < 16384) queue.push(location);
        if (results.length >= 2048) break;
      }
    }
  }
  return results;
}
