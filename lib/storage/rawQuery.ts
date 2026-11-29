import {
  getEIP1967StorageSlot,
  getERC7201StorageSlot,
} from "@/lib/storageSlots";
import { addSlot, slotHex, uint256, type StorageType } from "./model";
import { hashSlot, mappingSlot } from "./access";

export type RawQueryMode =
  | "slot"
  | "mapping"
  | "array"
  | "range"
  | "eip1967"
  | "erc7201";
export interface RawQueryInput {
  mode: RawQueryMode;
  slot: string;
  end: string;
  keyType: string;
  key: string;
  index: string;
  proxyField: string;
  namespace: string;
}
export function rawSlotQuery(input: RawQueryInput): {
  slot: string;
  end?: string;
} {
  if (input.mode === "eip1967") {
    if (!input.proxyField.trim()) throw new Error("Enter an EIP-1967 field.");
    return {
      slot: slotHex(uint256(getEIP1967StorageSlot(input.proxyField.trim()))),
    };
  }
  if (input.mode === "erc7201") {
    if (!input.namespace.trim()) throw new Error("Enter a namespace ID.");
    return { slot: getERC7201StorageSlot(input.namespace.trim()) };
  }
  let slot = uint256(input.slot.trim());
  if (input.mode === "mapping") {
    const key: StorageType = {
      label: input.keyType,
      encoding: "inplace",
      numberOfBytes: input.keyType === "address" ? "20" : "32",
    };
    const mapping: StorageType = {
      label: "mapping",
      encoding: "mapping",
      numberOfBytes: "32",
      key: "key",
      value: "value",
    };
    slot = mappingSlot(
      { storage: [], types: { key } },
      mapping,
      slot,
      input.key
    );
  } else if (input.mode === "array")
    slot = addSlot(hashSlot(slot), uint256(input.index.trim()));
  else if (input.mode === "range") {
    const end = uint256(input.end.trim());
    if (end < slot || end - slot >= 256n)
      throw new Error("Choose an inclusive range of at most 256 slots.");
    return { slot: slotHex(slot), end: slotHex(end) };
  }
  return { slot: slotHex(slot) };
}
