import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StorageIndexStore } from "./indexStore";
import { backfillStorageIndex } from "./indexer";
import { slotHex } from "./model";
const address = `0x${"11".repeat(20)}`;
let variant = 0,
  failBlock = 0,
  head = 3;
const dirs: string[] = [],
  stores: StorageIndexStore[] = [];
function setup(details = false) {
  variant = 0;
  failBlock = 0;
  head = 3;
  const dir = mkdtempSync(join(tmpdir(), "ethsh-backfill-"));
  dirs.push(dir);
  const path = join(dir, "index.sqlite");
  const config = {
    version: 1 as const,
    chainId: 1337,
    genesisHash: slotHex(99n),
    sourceId: "a".repeat(64),
    sourceLabel: "Fixture",
    addresses: [address],
    confirmations: "0",
    details,
  };
  const store = new StorageIndexStore(path, config);
  stores.push(store);
  return { store, path, config };
}
afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});
const blockHash = (n: number) =>
  n === 0 ? slotHex(99n) : slotHex(BigInt(n + (n > 1 ? variant * 1000 : 0)));
const txHash = (n: number) =>
  slotHex(BigInt(n * 100 + (n > 1 ? variant * 10000 : 0)));
const rpc = vi.fn(
  async (method: string, params: unknown[]): Promise<unknown> => {
    if (method === "eth_chainId") return "0x539";
    if (method === "eth_getBlockByNumber") {
      const n =
        params[0] === "latest" ? head : Number(BigInt(params[0] as string));
      if (n > head) return null;
      return {
        number: `0x${n.toString(16)}`,
        hash: blockHash(n),
        parentHash: n ? blockHash(n - 1) : slotHex(0n),
        transactions: n ? [txHash(n)] : [],
      };
    }
    if (method === "eth_getTransactionReceipt") {
      const n = [1, 2, 3].find((n) => txHash(n) === params[0])!;
      return {
        transactionHash: txHash(n),
        blockHash: blockHash(n),
        blockNumber: `0x${n.toString(16)}`,
        transactionIndex: "0x0",
        status: "0x1",
      };
    }
    if (method === "debug_traceTransaction") {
      const n = [1, 2, 3].find((n) => txHash(n) === params[0])!;
      if (n === failBlock) throw new Error("Provider interrupted");
      const options = params[1] as { tracer: string };
      if (options.tracer !== "prestateTracer")
        throw new Error("Custom tracer unsupported");
      return {
        pre: {},
        post: {
          [address]: {
            storage: { [slotHex(0n)]: slotHex(BigInt(n + variant)) },
          },
        },
      };
    }
    throw new Error("Unexpected RPC method");
  }
);
async function run(store: StorageIndexStore, from = 1n, to = 3n) {
  return backfillStorageIndex({
    store,
    rpc,
    from,
    to,
    signal: new AbortController().signal,
  });
}
it("resumes after interruption, commits complete blocks only, and is idempotent across restart", async () => {
  const { store, path, config } = setup();
  failBlock = 2;
  await expect(run(store)).rejects.toThrow(/interrupted/);
  expect(store.coverage(address)).toMatchObject({
    blocks: "1",
    job: { next: "2", status: "failed" },
  });
  expect(store.block(2n)).toBeUndefined();
  failBlock = 0;
  const reopened = new StorageIndexStore(path, config);
  stores.push(reopened);
  await run(reopened);
  const revision = reopened.revision();
  await run(reopened);
  expect(reopened.revision()).toBe(revision);
  expect(reopened.changes(address, slotHex(0n)).items).toHaveLength(3);
});
it("rolls back orphaned transactions and repairs a reorg before resuming", async () => {
  const { store } = setup();
  await run(store);
  const orphan = txHash(3);
  variant = 1;
  await run(store);
  expect(store.changes(address, slotHex(0n)).items[0].after).toBe(slotHex(4n));
  expect(() => store.evidence(address, orphan)).toThrow(/No indexed/);
  expect(store.coverage(address).ranges).toMatchObject([
    { from: "1", to: "3", endHash: blockHash(3) },
  ]);
});
it("checks older separated coverage anchors instead of trusting only the highest range", async () => {
  const { store } = setup();
  await run(store, 1n, 1n);
  await run(store, 3n, 3n);
  variant = 1;
  await run(store, 1n, 3n);
  expect(store.coverage(address).ranges).toHaveLength(1);
  expect(store.block(2n)?.hash).toBe(blockHash(2));
});
it("retains final-diff coverage with explicit unavailable detail capability", async () => {
  const { store } = setup(true);
  await run(store, 1n, 1n);
  expect(store.coverage(address)).toMatchObject({
    blocks: "1",
    detailedBlocks: "0",
  });
  expect(store.changes(address, slotHex(0n)).items[0].details).toBe(
    "unavailable"
  );
});
it("removes evidence above a verified shortened canonical head", async () => {
  const { store } = setup();
  await run(store);
  head = 1;
  await run(store, 1n, 1n);
  expect(store.coverage(address).ranges).toMatchObject([
    { from: "1", to: "1" },
  ]);
  expect(store.changes(address, slotHex(0n)).items).toHaveLength(1);
});
