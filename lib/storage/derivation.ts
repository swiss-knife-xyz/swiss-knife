import { childLocation, hashSlot, mappingKeyHex, rootLocation } from "./access";
import {
  slotHex,
  uint256,
  type ReadWord,
  type StorageLocation,
  type StorageScope,
} from "./model";

/** Explain the same validated access path used by the reader; never invent inferred keys. */
export async function explainStorageLocation(
  scope: StorageScope,
  selected: StorageLocation,
  read: ReadWord
) {
  if (selected.declaration === undefined)
    return ["Explicit physical slot; no declared path or type association."];
  const layout = scope.layout;
  const declaration = layout.storage[selected.declaration];
  let parent = rootLocation(layout, selected.declaration, uint256(scope.root));
  const lines = [
    `Root ${scope.root} + declaration slot ${declaration.slot} = ${slotHex(parent.slot)}; byte ${parent.offset}.`,
  ];
  for (const step of selected.path) {
    const type = layout.types[parent.type];
    const next = await childLocation(layout, parent, step, read);
    if (step.kind === "key") {
      let keyType = layout.types[type.key!];
      for (let depth = 0; keyType.underlying && depth < 64; depth++)
        keyType = layout.types[keyType.underlying];
      const key = mappingKeyHex(keyType, step.key);
      lines.push(
        `Mapping ${keyType.label}: keccak256(${key} || ${slotHex(parent.slot)}) = ${slotHex(next.slot)}. String/bytes keys use their unpadded contents; other keys occupy 32 bytes.`
      );
    } else if (step.kind === "member") {
      const member = type.members![step.index];
      lines.push(
        `Member ${member.label}: ${slotHex(parent.slot)} + ${member.slot} = ${slotHex(next.slot)}; byte ${next.offset}.`
      );
    } else {
      const base =
        type.encoding === "dynamic_array" ? hashSlot(parent.slot) : parent.slot;
      const element = layout.types[type.base!];
      const size = BigInt(element.numberOfBytes);
      const packed =
        element.encoding === "inplace" &&
        !element.members &&
        !element.base &&
        size <= 32n;
      const perSlot = packed ? 32n / size : 1n;
      const stride = packed ? 1n : (size + 31n) / 32n;
      lines.push(
        `Array base ${type.encoding === "dynamic_array" ? `keccak256(${slotHex(parent.slot)}) = ` : ""}${slotHex(base)}. Index ${step.index}: floor(index / ${perSlot}) × ${stride} slots; result ${slotHex(next.slot)}, byte ${next.offset}.`
      );
    }
    parent = next;
  }
  if (
    parent.slot !== selected.slot ||
    parent.offset !== selected.offset ||
    parent.type !== selected.type
  )
    throw new Error(
      "Selected location does not match its declared access path."
    );
  lines.push(
    "Slot arithmetic is modulo 2²⁵⁶. Byte offsets count from the least significant (rightmost) byte."
  );
  return lines;
}
