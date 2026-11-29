import type { Hex } from "viem";
import { childLocation, rootLocation } from "./access";
import { decodeStorageValue } from "./decode";
import {
  SLOT_MODULUS,
  fixedArrayLength,
  uint256,
  type StorageLocation,
  type StorageScope,
  type StorageValue,
} from "./model";

/** Bounded static interpretations of one word. Fixed-array indices are derived
 * arithmetically so a large static array never allocates one entry per element. */
export async function storageLocationsAtSlot(
  scope: StorageScope,
  slot: bigint,
  additional: StorageLocation[] = []
): Promise<StorageLocation[]> {
  const results: StorageLocation[] = [];
  const seen = new Set<string>();
  let work = 0;
  const noRead = async (): Promise<Hex> => {
    throw new Error("Trace interpretations do not read snapshots.");
  };
  async function visit(location: StorageLocation, depth = 0) {
    if (++work > 16384 || depth > 64 || results.length >= 64) return;
    const type = scope.layout.types[location.type];
    const span = (BigInt(type.numberOfBytes) + 31n) / 32n;
    const distance = (slot - location.slot + SLOT_MODULUS) % SLOT_MODULUS;
    if (distance >= span) return;
    if (type.members) {
      for (let i = 0; i < type.members.length; i++)
        await visit(
          await childLocation(
            scope.layout,
            location,
            { kind: "member", index: i },
            noRead
          ),
          depth + 1
        );
    } else if (type.base && type.encoding === "inplace") {
      const length = fixedArrayLength(type);
      if (length === undefined) return;
      const element = scope.layout.types[type.base];
      const size = BigInt(element.numberOfBytes);
      const packed = !element.members && !element.base && size <= 32n;
      const perSlot = packed ? 32n / size : 1n;
      const stride = packed ? 1n : (size + 31n) / 32n;
      const start = (distance / stride) * perSlot;
      for (let i = start; i < start + perSlot && i < length; i++)
        await visit(
          await childLocation(
            scope.layout,
            location,
            { kind: "index", index: i.toString() },
            noRead
          ),
          depth + 1
        );
    } else if (distance === 0n && type.encoding !== "mapping") {
      const key = JSON.stringify([
        location.slot.toString(),
        location.offset,
        location.type,
        location.label,
      ]);
      if (!seen.has(key)) {
        seen.add(key);
        results.push(location);
      }
    }
  }
  for (let i = 0; i < scope.layout.storage.length; i++)
    await visit(rootLocation(scope.layout, i, uint256(scope.root)));
  for (const location of additional.slice(0, 2048)) await visit(location);
  return results;
}

export async function interpretStorageWord(
  scope: StorageScope,
  location: StorageLocation,
  slot: bigint,
  word: Hex
): Promise<{ value?: StorageValue; unavailable?: string }> {
  try {
    return {
      value: await decodeStorageValue(
        scope.layout,
        location,
        async (requested) => {
          if (requested !== slot)
            throw new Error("Additional boundary words are unavailable.");
          return word;
        }
      ),
    };
  } catch {
    return {
      unavailable:
        "Additional boundary words or a supported type are required.",
    };
  }
}
