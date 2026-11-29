import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  block: vi.fn(),
  chain: vi.fn(),
  ready: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/lib/publicClient", () => ({
  getPublicClient: () => ({ getBlock: mocks.block, getChainId: mocks.chain }),
}));
vi.mock("@/lib/customChains/store", () => ({
  waitForCustomChains: mocks.ready,
}));
import { fetchStorageHistory, verifyIndexedHistory } from "./historyBrowser";
import type { StorageHistoryCoverage } from "./historyModel";
import { slotHex } from "./model";
const address = `0x${"11".repeat(20)}`;
const coverage: StorageHistoryCoverage = {
  version: 1,
  chainId: 1337,
  genesisHash: slotHex(0n),
  sourceLabel: "Local",
  address,
  revision: "1",
  confirmations: "0",
  ranges: [{ from: "1", to: "5", endHash: slotHex(5n) }],
  rangesTruncated: false,
  blocks: "5",
  detailedBlocks: "5",
  lastCheckedAt: null,
};
beforeEach(() => {
  mocks.block.mockReset();
  mocks.chain.mockReset();
  mocks.ready.mockReset();
  mocks.fetch.mockReset();
  mocks.chain.mockResolvedValue(1337);
  mocks.block.mockImplementation(async ({ blockNumber }) => ({
    hash: slotHex(blockNumber),
  }));
  vi.stubGlobal("fetch", mocks.fetch);
});
it("waits for saved settings and verifies canonical record blocks without proxying an RPC URL", async () => {
  await verifyIndexedHistory(
    coverage,
    1337,
    address,
    [{ number: "2", hash: slotHex(2n) }],
    new AbortController().signal
  );
  expect(mocks.ready).toHaveBeenCalled();
  expect(mocks.block.mock.calls.map((call) => call[0].blockNumber)).toEqual([
    0n,
    5n,
    2n,
  ]);
  mocks.fetch.mockResolvedValue(Response.json({ coverage, items: [] }));
  await fetchStorageHistory(
    { chainId: 1337, address, kind: "changes", slot: slotHex(0n) },
    new AbortController().signal
  );
  const url = mocks.fetch.mock.calls[0][0];
  expect(url).toContain("/api/storage/history?");
  expect(url).not.toContain("rpc");
});
it("rejects same-ID fork mismatches and sanitizes selected-endpoint diagnostics", async () => {
  mocks.block.mockResolvedValue({ hash: slotHex(999n) });
  await expect(
    verifyIndexedHistory(
      coverage,
      1337,
      address,
      [],
      new AbortController().signal
    )
  ).rejects.toThrow(/canonical blocks/);
  mocks.block.mockRejectedValue(new Error("https://private.rpc/SECRET"));
  await expect(
    verifyIndexedHistory(
      coverage,
      1337,
      address,
      [],
      new AbortController().signal
    )
  ).rejects.toThrow(/no fallback/);
});
it("does not verify an indexed response for another storage owner", async () => {
  await expect(
    verifyIndexedHistory(
      coverage,
      1337,
      `0x${"22".repeat(20)}`,
      [],
      new AbortController().signal
    )
  ).rejects.toThrow(/identity mismatch/);
  expect(mocks.block).not.toHaveBeenCalled();
});
