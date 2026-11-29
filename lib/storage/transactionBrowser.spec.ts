import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  custom: false,
  ready: vi.fn(),
  request: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/lib/customChains/store", () => ({
  waitForCustomChains: mocks.ready,
}));
vi.mock("@/lib/publicClient", () => ({
  getPublicClient: () => ({ request: mocks.request }),
}));
vi.mock("@/data/networks", () => ({
  getRuntimeCustomChain: () => (mocks.custom ? { id: 1 } : undefined),
  alchemyStorageTraceNetworks: { 1: "eth-mainnet", 8453: "base-mainnet" },
}));
import {
  fetchStorageTransaction,
  fetchStorageJournal,
  fetchStoragePrestate,
} from "./transactionBrowser";
import type { StorageTransactionDocument } from "./transaction";
const hash = `0x${"11".repeat(32)}`;
it("keeps prestate collection direct on a saved fork and never retries through hosting", async () => {
  mocks.custom = true;
  mocks.request.mockRejectedValue(new Error("https://rpc/SECRET"));
  await expect(
    fetchStoragePrestate(
      { chainId: 1 } as StorageTransactionDocument,
      new AbortController().signal
    )
  ).rejects.toThrow(/selected RPC/);
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("never sends a detailed custom tracer to the hosted provider or retries a failed saved RPC", async () => {
  const document = { chainId: 1 } as StorageTransactionDocument;
  await expect(
    fetchStorageJournal(document, new AbortController().signal)
  ).rejects.toThrow(/saved Geth RPC/);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.request).not.toHaveBeenCalled();
  mocks.custom = true;
  mocks.request.mockRejectedValue(new Error("https://rpc/SECRET"));
  await expect(
    fetchStorageJournal(document, new AbortController().signal)
  ).rejects.toThrow(/saved RPC could not collect/);
  expect(mocks.fetch).not.toHaveBeenCalled();
});
beforeEach(() => {
  mocks.custom = false;
  mocks.ready.mockReset();
  mocks.request.mockReset();
  mocks.fetch.mockReset();
  vi.stubGlobal("fetch", mocks.fetch);
});
it("keeps same-ID saved endpoints direct with no hosted fallback or leaked error diagnostics", async () => {
  mocks.custom = true;
  mocks.request.mockRejectedValue(new Error("https://rpc.example/PRIVATE_KEY"));
  await expect(
    fetchStorageTransaction(1, hash, new AbortController().signal)
  ).rejects.toThrow(/selected RPC/);
  expect(mocks.ready).toHaveBeenCalled();
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.request.mock.calls[0][0]).toEqual({
    method: "eth_chainId",
    params: [],
  });
});
it("never accepts hosted identity mismatches", async () => {
  mocks.fetch.mockResolvedValue(
    Response.json({
      version: 1,
      source: "geth-prestate-diff",
      chainId: 2,
      transactionHash: hash,
    })
  );
  await expect(
    fetchStorageTransaction(1, hash, new AbortController().signal)
  ).rejects.toThrow(/identity mismatch/);
  expect(mocks.request).not.toHaveBeenCalled();
});
it("uses a direct public attempt only if hosting is explicitly unavailable", async () => {
  mocks.fetch.mockResolvedValue(
    Response.json({ unavailable: true }, { status: 503 })
  );
  mocks.request.mockRejectedValue(new Error("disabled"));
  await expect(
    fetchStorageTransaction(1, hash, new AbortController().signal)
  ).rejects.toThrow(/selected RPC/);
  expect(mocks.request).toHaveBeenCalledTimes(1);
});
it("does not fall back after a hosted rate limit", async () => {
  mocks.fetch.mockResolvedValue(
    Response.json(
      { error: "Tracing provider rate limit reached." },
      { status: 429 }
    )
  );
  await expect(
    fetchStorageTransaction(1, hash, new AbortController().signal)
  ).rejects.toThrow(/rate limit/);
  expect(mocks.request).not.toHaveBeenCalled();
});

it.each([1, 8453])(
  "sends only chain and hash to same-origin hosting on chain %s",
  async (chainId) => {
    const document = {
      version: 1,
      source: "geth-prestate-diff",
      chainId,
      transactionHash: hash,
    };
    mocks.fetch.mockResolvedValue(Response.json(document));
    await expect(
      fetchStorageTransaction(chainId, hash, new AbortController().signal)
    ).resolves.toEqual(document);
    expect(mocks.fetch).toHaveBeenCalledWith(
      "/api/storage/trace",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        body: JSON.stringify({ chainId, hash }),
      })
    );
    expect(mocks.request).not.toHaveBeenCalled();
  }
);
