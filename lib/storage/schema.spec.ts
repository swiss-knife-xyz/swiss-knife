import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { importStorageLayout, parseStorageLayout } from "./schema";
import { associateRuntime, parseSourcifyLayout } from "./sourcify";
import { decodeStorageValue } from "./decode";
import { rootLocation } from "./access";
import { MAX_SLOT, addSlot, slotHex } from "./model";

const layout = () => ({
  storage: [{ label: "value", slot: "0", offset: 0, type: "u" }],
  types: { u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" } },
});
describe("validated storage artifacts", () => {
  it("normalizes saved live Sourcify fixtures and preserves match quality", () => {
    for (const name of ["UNI", "PoolManager"]) {
      const data = JSON.parse(
        readFileSync(
          new URL(
            `../../_docs/research/evm-storage/evidence/sourcify-${name}.json`,
            import.meta.url
          ),
          "utf8"
        )
      );
      const artifact = parseSourcifyLayout(data, 1, data.address);
      expect(artifact.scopes[0].layout.storage.length).toBe(
        name === "UNI" ? 9 : 7
      );
      expect(artifact.runtimeMatch).toBe(data.runtimeMatch);
      expect(artifact.warnings).toEqual([]);
      expect(artifact.notes).toContain(
        "Compiler layout may omit namespaced or assembly storage."
      );
    }
  });
  it("does not confuse DAI's null layout with no storage", () => {
    const data = JSON.parse(
      readFileSync(
        new URL(
          "../../_docs/research/evm-storage/evidence/sourcify-DAI.json",
          import.meta.url
        ),
        "utf8"
      )
    );
    expect(() => parseSourcifyLayout(data, 1, data.address)).toThrow(
      "layout is unavailable"
    );
  });
  it("requires identity and runtime verification for a provider layout", () => {
    const address = "0x1111111111111111111111111111111111111111";
    const data = {
      chainId: "1",
      address,
      match: "match",
      runtimeMatch: "match",
      storageLayout: layout(),
      runtimeBytecode: { onchainBytecode: "0x6000" },
    };
    expect(() =>
      parseSourcifyLayout({ ...data, chainId: "2" }, 1, address)
    ).toThrow("runtime");
    expect(() =>
      parseSourcifyLayout({ ...data, runtimeMatch: null }, 1, address)
    ).toThrow("runtime");
    const artifact = parseSourcifyLayout(data, 1, address);
    expect(() => associateRuntime(artifact, "0x6001")).toThrow(
      "does not match"
    );
    expect(associateRuntime(artifact, "0x6000")).toBe(artifact);
  });
  it("rejects crossing byte ranges and missing references", () => {
    const v = layout();
    v.storage[0].offset = 1;
    expect(() => parseStorageLayout(v)).toThrow("crosses");
    expect(() => parseStorageLayout({ ...layout(), types: {} })).toThrow(
      "Missing"
    );
  });
  it("rejects invalid elementary sizes and oversized input", () => {
    const v = layout();
    v.types.u.numberOfBytes = "20";
    expect(() => parseStorageLayout(v)).toThrow("integer");
    expect(() => importStorageLayout(" ".repeat(2 * 1024 * 1024 + 1))).toThrow(
      "2 MiB"
    );
  });
  it("accepts empty compiler layout and uses prototype-free type dictionaries", () => {
    expect(parseStorageLayout({ storage: [], types: null }).storage).toEqual(
      []
    );
    expect(Object.getPrototypeOf(parseStorageLayout(layout()).types)).toBe(
      null
    );
  });
  it("rejects static recursive types while allowing mapping recursion", () => {
    const member = { label: "child", type: "s", slot: "0", offset: 0 };
    expect(() =>
      parseStorageLayout({
        storage: [],
        types: {
          s: {
            label: "struct S",
            encoding: "inplace",
            numberOfBytes: "32",
            members: [member],
          },
        },
      })
    ).toThrow("Recursive");
    expect(
      parseStorageLayout({
        storage: [],
        types: {
          s: {
            label: "struct S",
            encoding: "inplace",
            numberOfBytes: "32",
            members: [{ ...member, type: "m" }],
          },
          m: {
            label: "mapping(uint256 => S)",
            encoding: "mapping",
            numberOfBytes: "32",
            key: "u",
            value: "s",
          },
          u: layout().types.u,
        },
      }).types.m.value
    ).toBe("s");
  });
  it("wraps physical slot arithmetic without losing precision", () => {
    expect(addSlot(MAX_SLOT, 1n)).toBe(0n);
    expect(() => slotHex(-1n)).toThrow("range");
  });
  it("keeps invalid UTF-8 as raw bytes and rejects corrupt dynamic lengths", async () => {
    const v = parseStorageLayout({
      storage: [{ label: "text", slot: "0", offset: 0, type: "s" }],
      types: { s: { label: "string", encoding: "bytes", numberOfBytes: "32" } },
    });
    const invalid = `0xfffe${"00".repeat(29)}04` as const;
    expect(
      await decodeStorageValue(v, rootLocation(v, 0), async () => invalid)
    ).toMatchObject({
      value: "0xfffe",
      warning: expect.stringContaining("UTF-8"),
    });
    await expect(
      decodeStorageValue(v, rootLocation(v, 0), async () => slotHex(64n))
    ).rejects.toThrow("length encoding");
    await expect(
      decodeStorageValue(v, rootLocation(v, 0), async () => slotHex(3n))
    ).rejects.toThrow("length encoding");
  });
});
