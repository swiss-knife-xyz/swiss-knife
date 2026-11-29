import { expect, it } from "vitest";
import { explainStorageLocation } from "./derivation";
import { resolveLocation } from "./access";
import { parseStorageLayout } from "./schema";
import { slotHex } from "./model";
it("explains a namespaced mapping into a packed dynamic array and rejects a mismatched physical slot", async () => {
  const layout = parseStorageLayout({
    storage: [{ label: "items", slot: "3", offset: 0, type: "m" }],
    types: {
      u: { label: "uint16", encoding: "inplace", numberOfBytes: "2" },
      a: {
        label: "uint16[]",
        encoding: "dynamic_array",
        numberOfBytes: "32",
        base: "u",
      },
      m: {
        label: "mapping(uint16=>uint16[])",
        encoding: "mapping",
        numberOfBytes: "32",
        key: "u",
        value: "a",
      },
    },
  });
  const scope = {
    id: "manual",
    label: "Namespace",
    root: "256",
    provenance: "manual" as const,
    layout,
  };
  const read = async () => slotHex(100n);
  const location = await resolveLocation(
    layout,
    0,
    [
      { kind: "key", key: "7" },
      { kind: "index", index: "17" },
    ],
    read,
    256n
  );
  const lines = await explainStorageLocation(scope, location, read);
  expect(lines[0]).toContain("Root 256 + declaration slot 3");
  expect(lines[1]).toContain("Mapping uint16: keccak256");
  expect(lines[2]).toContain("floor(index / 16) × 1");
  expect(lines[2]).toContain("byte 2");
  await expect(
    explainStorageLocation(scope, { ...location, slot: 0n }, read)
  ).rejects.toThrow("does not match");
});
