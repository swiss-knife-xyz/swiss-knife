import { describe, expect, it } from "vitest";
import { detectStorageValueFormat, formatStorageValue } from "./valueFormat";

const word = (value: string) => `0x${value.padStart(64, "0")}`;

describe("raw storage value formatting", () => {
  it("recognizes a padded address and retains the complete hex word", () => {
    const address = "fcb19e6a322b27c06842a71e8c725399f049ae3a";
    const raw = word(address);
    expect(detectStorageValueFormat(raw)).toBe("address");
    expect(formatStorageValue(raw, "address").toLowerCase()).toBe(
      `0x${address}`
    );
    expect(formatStorageValue(raw, "hex")).toBe(raw);
  });

  it("keeps the storage-slots heuristics for small integers, booleans and ambiguous words", () => {
    expect(detectStorageValueFormat(word("0"))).toBe("hex");
    expect(detectStorageValueFormat(word("1"))).toBe("bool");
    expect(formatStorageValue(word("1"), "bool")).toBe("true");
    expect(detectStorageValueFormat(word("6553f100"))).toBe("uint256");
    expect(formatStorageValue(word("6553f100"), "uint256")).toBe("1700000000");
    expect(detectStorageValueFormat(`0x${"f".repeat(64)}`)).toBe("hex");
    expect(formatStorageValue(`0x${"f".repeat(64)}`, "int256")).toBe("-1");
  });

  it("leaves malformed values intact", () => {
    expect(detectStorageValueFormat("0xinvalid")).toBe("hex");
    expect(formatStorageValue("0xinvalid", "address")).toBe("0xinvalid");
  });
});
