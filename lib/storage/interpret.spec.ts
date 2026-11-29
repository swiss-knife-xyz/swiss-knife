import { expect, it } from "vitest";
import { parseStorageLayout } from "./schema";
import { slotHex, MAX_SLOT, type StorageScope } from "./model";
import { storageLocationsAtSlot, interpretStorageWord } from "./interpret";

const scope: StorageScope = {
  id: "root",
  label: "Root",
  root: "0",
  provenance: "manual",
  layout: parseStorageLayout({
    storage: [{ label: "huge", slot: "0", offset: 0, type: "a" }],
    types: {
      u: { label: "uint24", encoding: "inplace", numberOfBytes: "3" },
      a: {
        label: "uint24[1000000000000]",
        base: "u",
        encoding: "inplace",
        numberOfBytes: "3200000000000",
      },
    },
  }),
};
it("derives only the packed elements intersecting a word in a huge fixed array", async () => {
  const locations = await storageLocationsAtSlot(scope, 99999999999n);
  expect(locations).toHaveLength(10);
  expect(locations[0].label).toBe("huge[999999999990]");
  expect(locations.at(-1)?.offset).toBe(27);
  expect(
    (
      await interpretStorageWord(
        scope,
        locations[0],
        99999999999n,
        slotHex(77n)
      )
    ).value?.value
  ).toBe("77");
});
it("supports modulo slot wrapping for explicit namespace roots", async () => {
  const wrapped = { ...scope, root: MAX_SLOT.toString() };
  const locations = await storageLocationsAtSlot(wrapped, 0n);
  expect(locations[0].label).toBe("huge[10]");
});
it("does not invent missing long-byte dependencies", async () => {
  const bytes: StorageScope = {
    id: "root",
    label: "Root",
    root: "0",
    provenance: "manual",
    layout: parseStorageLayout({
      storage: [{ label: "text", slot: "0", offset: 0, type: "b" }],
      types: { b: { label: "string", encoding: "bytes", numberOfBytes: "32" } },
    }),
  };
  const [location] = await storageLocationsAtSlot(bytes, 0n);
  expect(
    (await interpretStorageWord(bytes, location, 0n, slotHex(65n))).unavailable
  ).toBeDefined();
});
