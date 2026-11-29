import type { Hex } from "viem";
import { childLocation, rootLocation } from "./access";
import { keyValue } from "./preimages";
import {
  slotHex,
  uint256,
  type StorageLocation,
  type StorageScope,
} from "./model";

/** Candidates are hints only. A path is usable only if its derived slot matches
 * the selected changed word under the code-associated layout. */
export async function matchTransactionMappingPaths(
  scope: StorageScope,
  candidates: readonly Hex[],
  target: bigint
): Promise<StorageLocation[]> {
  const queue = scope.layout.storage.map((_, i) =>
    rootLocation(scope.layout, i, uint256(scope.root))
  );
  const matches: StorageLocation[] = [];
  const words = [
    ...new Set(
      candidates.slice(0, 64).filter((w) => /^0x[\da-f]{64}$/i.test(w))
    ),
  ].slice(0, 64);
  const noRead = async (): Promise<Hex> => {
    throw Error("Mapping discovery does not read state.");
  };
  let work = 0;
  while (queue.length && work < 4096 && matches.length < 64) {
    const parent = queue.shift()!;
    if (parent.path.length >= 16) continue;
    const type = scope.layout.types[parent.type];
    if (type.members) {
      for (let i = 0; i < type.members.length && ++work <= 4096; i++) {
        queue.push(
          await childLocation(
            scope.layout,
            parent,
            { kind: "member", index: i },
            noRead
          )
        );
      }
    } else if (type.encoding === "mapping" && type.key) {
      let keyType = scope.layout.types[type.key];
      let depth = 0;
      while (keyType.underlying && depth++ < 64)
        keyType = scope.layout.types[keyType.underlying];
      // Dynamic string/bytes keys need ABI-aware data, not arbitrary word guesses.
      if (keyType.label === "string" || keyType.label === "bytes") continue;
      for (const word of words) {
        if (++work > 4096) break;
        const key = keyValue(keyType, word);
        if (key === undefined) continue;
        try {
          const child = await childLocation(
            scope.layout,
            parent,
            { kind: "key", key },
            noRead
          );
          if (slotHex(child.slot) === slotHex(target)) matches.push(child);
          const childType = scope.layout.types[child.type];
          if (childType.encoding === "mapping" || childType.members)
            queue.push(child);
        } catch {
          /* A candidate outside the declared key type is not a match. */
        }
      }
    } else if (parent.path.some((step) => step.kind === "key")) {
      // Struct members may occupy words after the mapping's hashed root.
      if (parent.slot === target) matches.push(parent);
    }
  }
  return matches;
}
