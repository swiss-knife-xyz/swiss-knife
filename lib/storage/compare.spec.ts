import { expect, it } from "vitest";
import { StorageReadSession } from "./reader";
import { slotHex, type StorageScope } from "./model";
import { parseStorageLayout } from "./schema";
import { rootLocation } from "./access";
import { compareStorageLocation, type ComparisonContext } from "./compare";
const address = "0x1111111111111111111111111111111111111111";
const scope: StorageScope = {
  id: "root",
  label: "Root",
  root: "0",
  provenance: "compiler",
  layout: parseStorageLayout({
    storage: [{ label: "supply", type: "u", slot: "0", offset: 0 }],
    types: {
      u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
    },
  }),
};
async function context(
  number: bigint,
  word: bigint,
  code = "0x6000" as `0x${string}`,
  selectedScope: StorageScope | undefined = scope
): Promise<ComparisonContext> {
  const session = await StorageReadSession.create({
    chainId: 1,
    address,
    endpoint: "test",
    blockNumber: number,
    signal: new AbortController().signal,
    rpc: {
      chainId: async () => 1,
      block: async () => ({ number, hash: slotHex(number) }),
      word: async () => slotHex(word),
      code: async () => code,
    },
  });
  return { session, code, codeAddress: address, scope: selectedScope };
}
it("compares exact requested words and typed values at independently pinned blocks", async () => {
  const result = await compareStorageLocation(
    await context(1n, 123n),
    await context(2n, 456n),
    rootLocation(scope.layout, 0)
  );
  expect(result.rawChanged).toBe(true);
  expect(result.valueChanged).toBe(true);
  expect(result.before.interpretations[0].value?.value).toBe("123");
  expect(result.after.interpretations[0].value?.value).toBe("456");
  expect(result.before.block.number).toBe("1");
});
it("preserves both old packed fields when an upgrade changes a full-word declaration", async () => {
  const old: StorageScope = {
    ...scope,
    layout: parseStorageLayout({
      storage: [
        { label: "low", type: "u", slot: "0", offset: 0 },
        { label: "high", type: "u", slot: "0", offset: 16 },
      ],
      types: {
        u: { label: "uint128", encoding: "inplace", numberOfBytes: "16" },
      },
    }),
  };
  const result = await compareStorageLocation(
    await context(1n, 1n + (2n << 128n), "0x6001", old),
    await context(2n, 3n),
    rootLocation(scope.layout, 0)
  );
  expect(
    result.before.interpretations.map((i) => [i.location.label, i.value?.value])
  ).toEqual([
    ["low", "1"],
    ["high", "2"],
  ]);
  expect(result.after.interpretations[0].location.label).toBe("supply");
  expect(result.valueChanged).toBeUndefined();
});
it("keeps unverified earlier code raw and never assigns the current declaration to it", async () => {
  const earlier = await context(1n, 123n, "0x6001");
  earlier.scope = undefined;
  const result = await compareStorageLocation(
    earlier,
    await context(2n, 456n),
    rootLocation(scope.layout, 0)
  );
  expect(result.before.word).toBe(slotHex(123n));
  expect(result.before.interpretations).toHaveLength(0);
});
