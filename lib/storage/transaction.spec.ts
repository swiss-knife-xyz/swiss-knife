import { describe, expect, it } from "vitest";
import {
  collectStorageTransaction,
  decodeTransactionLocation,
  normalizePrestateDiff,
} from "./transaction";
import { slotHex, type StorageLayout } from "./model";
import { rootLocation } from "./access";

const address = `0x${"11".repeat(20)}`;
const hash = `0x${"22".repeat(32)}`;
const blockHash = `0x${"33".repeat(32)}`;
const parentHash = `0x${"44".repeat(32)}`;
const layout: StorageLayout = {
  storage: [{ label: "a", slot: "0", offset: 0, type: "uint" }],
  types: {
    uint: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
  },
};
const diff = {
  pre: { [address]: { storage: { "0x0": "0x2", "0x1": "0x3" } } },
  post: { [address]: { storage: { "0x0": "0x4", "0x2": "0x5" } } },
};
function provider(
  options: {
    reorg?: boolean;
    status?: string;
    transaction?: string;
    trace?: unknown;
  } = {}
) {
  let blockReads = 0;
  return async (method: string) => {
    if (method === "eth_chainId") return "0x1";
    if (method === "eth_getTransactionReceipt")
      return {
        transactionHash: hash,
        blockHash,
        blockNumber: "0x9",
        transactionIndex: "0x0",
        status: options.status ?? "0x1",
      };
    if (method === "eth_getBlockByNumber")
      return {
        hash: options.reorg && blockReads++ ? parentHash : blockHash,
        parentHash,
        number: "0x9",
        transactions: [options.transaction ?? hash],
      };
    if (method === "debug_traceTransaction") return options.trace ?? diff;
    throw new Error("Unexpected method");
  };
}
describe("transaction boundary storage evidence", () => {
  it("normalizes Geth insertion, update and clearing with exact zero semantics", () => {
    expect(normalizePrestateDiff(diff).changes).toEqual([
      { address, slot: slotHex(0n), before: slotHex(2n), after: slotHex(4n) },
      { address, slot: slotHex(1n), before: slotHex(3n), after: slotHex(0n) },
      { address, slot: slotHex(2n), before: slotHex(0n), after: slotHex(5n) },
    ]);
  });
  it("rejects missing diff halves, duplicate canonical slots and malformed words", () => {
    expect(() => normalizePrestateDiff({ pre: {} })).toThrow();
    expect(() =>
      normalizePrestateDiff({
        pre: { [address]: { storage: { "0x0": "0x1", "0x00": "0x2" } } },
        post: {},
      })
    ).toThrow(/Duplicate/);
    expect(() =>
      normalizePrestateDiff({
        pre: {},
        post: { [address]: { storage: { "0x0": "0x" } } },
      })
    ).toThrow();
  });
  it("pins receipt/block/index identity, then rechecks canonicality", async () => {
    const document = await collectStorageTransaction(1, hash, provider());
    expect(document.block).toEqual({
      number: "9",
      hash: blockHash,
      parentHash,
    });
    expect(document.transactionIndex).toBe("0");
    await expect(
      collectStorageTransaction(1, hash, provider({ reorg: true }))
    ).rejects.toThrow(/reorganized/);
    await expect(
      collectStorageTransaction(1, hash, provider({ transaction: parentHash }))
    ).rejects.toThrow(/position/);
    await expect(
      collectStorageTransaction(2, hash, provider())
    ).rejects.toThrow(/chain mismatch/);
  });
  it("keeps an empty reverted diff successful and rejects contradictory committed writes", async () => {
    expect(
      (
        await collectStorageTransaction(
          1,
          hash,
          provider({ status: "0x0", trace: { pre: {}, post: {} } })
        )
      ).status
    ).toBe("reverted");
    await expect(
      collectStorageTransaction(1, hash, provider({ status: "0x0" }))
    ).rejects.toThrow(/Reverted transaction/);
  });
  it("decodes evidenced words and refuses to invent unobserved boundary dependencies", async () => {
    const document = await collectStorageTransaction(1, hash, provider());
    expect(
      (
        await decodeTransactionLocation(
          document,
          address,
          "before",
          layout,
          rootLocation(layout, 0)
        )
      ).value
    ).toBe("2");
    expect(
      (
        await decodeTransactionLocation(
          document,
          address,
          "after",
          layout,
          rootLocation(layout, 0)
        )
      ).value
    ).toBe("4");
    await expect(
      decodeTransactionLocation(document, address, "before", layout, {
        ...rootLocation(layout, 0),
        slot: 99n,
      })
    ).rejects.toThrow(/required word/);
  });
});

it("uses only identity-matched transaction input and bounded receipt words as key hints", async () => {
  const base = provider();
  const inputWord = slotHex(7n),
    logWord = slotHex(8n);
  const collect = (txHash: string) =>
    collectStorageTransaction(1, hash, async (method) => {
      if (method === "eth_getTransactionByHash")
        return {
          hash: txHash,
          blockHash,
          transactionIndex: "0x0",
          from: address,
          input: `0xa9059cbb${inputWord.slice(2)}`,
        };
      const result = await base(method);
      return method === "eth_getTransactionReceipt"
        ? {
            ...(result as object),
            logs: [{ address, topics: [slotHex(99n), logWord], data: "0x" }],
          }
        : result;
    });
  const valid = await collect(hash);
  expect(valid.mappingKeys).toContain(inputWord);
  expect(valid.mappingKeys).toContain(logWord);
  expect(valid.mappingKeys).not.toContain(slotHex(99n));
  expect((await collect(parentHash)).mappingKeys).not.toContain(inputWord);
});
