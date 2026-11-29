import { expect, it } from "vitest";
import { concatHex, encodeAbiParameters, keccak256 } from "viem";
import {
  getEIP1967StorageSlot,
  getERC7201StorageSlot,
} from "@/lib/storageSlots";
import { MAX_SLOT, slotHex } from "./model";
import { rawSlotQuery, type RawQueryInput } from "./rawQuery";
const base: RawQueryInput = {
  mode: "slot",
  slot: "3",
  end: "18",
  keyType: "uint256",
  key: "7",
  index: "2",
  proxyField: "implementation",
  namespace: "example.storage.Token",
};
it("derives typed mapping slots and dynamic-array word offsets", () => {
  const key = "0x1111111111111111111111111111111111111111";
  expect(
    rawSlotQuery({ ...base, mode: "mapping", keyType: "address", key }).slot
  ).toBe(
    keccak256(
      concatHex([
        encodeAbiParameters([{ type: "address" }], [key]),
        slotHex(3n),
      ])
    )
  );
  expect(rawSlotQuery({ ...base, mode: "array" }).slot).toBe(
    slotHex(BigInt(keccak256(slotHex(3n))) + 2n)
  );
  expect(
    rawSlotQuery({ ...base, mode: "array", index: MAX_SLOT.toString() }).slot
  ).toBe(slotHex(BigInt(keccak256(slotHex(3n))) - 1n));
  expect(() =>
    rawSlotQuery({ ...base, mode: "array", index: (MAX_SLOT + 1n).toString() })
  ).toThrow();
});
it("validates slot ranges before starting reads", () => {
  expect(
    rawSlotQuery({ ...base, mode: "range", slot: "0", end: "255" })
  ).toEqual({ slot: slotHex(0n), end: slotHex(255n) });
  expect(() =>
    rawSlotQuery({ ...base, mode: "range", slot: "0", end: "256" })
  ).toThrow("256 slots");
  expect(() => rawSlotQuery({ ...base, mode: "range", end: "2" })).toThrow();
  expect(() => rawSlotQuery({ ...base, slot: "invalid" })).toThrow();
});
it("uses the shared EIP-1967 and ERC-7201 slot calculations", () => {
  expect(rawSlotQuery({ ...base, mode: "eip1967" }).slot).toBe(
    slotHex(getEIP1967StorageSlot("implementation"))
  );
  expect(rawSlotQuery({ ...base, mode: "erc7201" }).slot).toBe(
    getERC7201StorageSlot(base.namespace)
  );
  expect(() =>
    rawSlotQuery({ ...base, mode: "erc7201", namespace: "" })
  ).toThrow();
});
