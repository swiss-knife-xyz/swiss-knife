import { expect, it } from "vitest";
import { transactionMappingKeys } from "./transactionHints";
import { matchTransactionMappingPaths } from "./transactionKeys";
import { slotHex, type StorageScope } from "./model";
import { childLocation, rootLocation } from "./access";
const scope: StorageScope = {
  id: "root",
  label: "Root",
  root: "0",
  provenance: "sourcify",
  layout: {
    storage: [{ label: "allowances", slot: "3", offset: 0, type: "outer" }],
    types: {
      u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
      outer: {
        label: "mapping(uint256 => mapping(uint256 => uint256))",
        encoding: "mapping",
        numberOfBytes: "32",
        key: "u",
        value: "inner",
      },
      inner: {
        label: "mapping(uint256 => uint256)",
        encoding: "mapping",
        numberOfBytes: "32",
        key: "u",
        value: "u",
      },
    },
  },
};
it("matches nested keys only when the entire derived slot matches", async () => {
  const read = async () => slotHex(0n);
  const a = await childLocation(
    scope.layout,
    rootLocation(scope.layout, 0),
    { kind: "key", key: "7" },
    read
  );
  const b = await childLocation(
    scope.layout,
    a,
    { kind: "key", key: "9" },
    read
  );
  const result = await matchTransactionMappingPaths(
    scope,
    [slotHex(7n), slotHex(9n)],
    b.slot
  );
  expect(result.map((r) => r.label)).toEqual(["allowances[7][9]"]);
  expect(
    await matchTransactionMappingPaths(scope, [slotHex(8n)], b.slot)
  ).toEqual([]);
});
it("collects bounded input and event candidates without trusting them as labels", () => {
  const a = `0x${"11".repeat(20)}`;
  const keys = transactionMappingKeys(
    { from: a, input: `0xa9059cbb${slotHex(7n).slice(2)}` },
    { logs: [{ topics: [slotHex(99n), slotHex(9n)], data: slotHex(10n) }] }
  );
  expect(keys).toContain(`0x${"0".repeat(24)}${a.slice(2)}`);
  expect(keys).toContain(slotHex(7n));
  expect(keys).toContain(slotHex(9n));
  expect(keys).not.toContain(slotHex(99n));
  expect(
    transactionMappingKeys(
      {},
      {
        logs: Array.from({ length: 1000 }, (_, i) => ({
          data: slotHex(BigInt(i)),
        })),
      }
    ).length
  ).toBe(64);
});
