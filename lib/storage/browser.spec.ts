import { beforeEach, expect, it, vi } from "vitest";
import { slotHex } from "./model";
const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  ready: vi.fn(async () => {}),
  unavailable: false,
}));
vi.mock("@/lib/publicClient", () => ({
  getPublicClient: () => {
    if (mocks.unavailable)
      throw new Error("getPublicClient: unsupported chainId 1337");
    return { request: mocks.request };
  },
}));
vi.mock("@/lib/customChains/store", () => ({
  waitForCustomChains: mocks.ready,
}));
import { createBrowserStorageSession, rejectsHashSelector } from "./browser";
const address = "0x1111111111111111111111111111111111111111";
beforeEach(() => {
  mocks.request.mockReset();
  mocks.unavailable = false;
  mocks.ready.mockClear();
  mocks.request.mockImplementation(async ({ method, params }) => {
    if (method === "eth_chainId") return "0x1";
    if (method === "eth_getBlockByNumber")
      return { number: "0xa", hash: slotHex(10n) };
    if (method === "eth_getStorageAt") return slotHex(99n);
    if (method === "eth_getCode") return "0x6000";
    throw new Error(`Unexpected ${method}/${params}`);
  });
});
const create = () =>
  createBrowserStorageSession({
    chainId: 1,
    address,
    endpoint: "opaque:1",
    signal: new AbortController().signal,
  });
it("provides an actionable error when a linked custom network has been removed", async () => {
  mocks.unavailable = true;
  await expect(create()).rejects.toThrow(
    "The selected network is unavailable. Configure its RPC or select another network."
  );
  expect(mocks.request).not.toHaveBeenCalled();
});
it("waits for saved RPC settings and prefers canonical block hash selectors", async () => {
  const session = await create();
  const action = session.action();
  expect(await action.read(0n)).toBe(slotHex(99n));
  await action.finish();
  expect(mocks.ready).toHaveBeenCalledOnce();
  expect(mocks.request).toHaveBeenCalledWith({
    method: "eth_getStorageAt",
    params: [
      address,
      slotHex(0n),
      { blockHash: slotHex(10n), requireCanonical: true },
    ],
  });
});
it("falls back to the same block number only for hash-selector format rejection", async () => {
  const normal = mocks.request.getMockImplementation()!;
  mocks.request.mockImplementation(async (args) => {
    if (
      args.method === "eth_getStorageAt" &&
      typeof args.params[2] === "object"
    )
      throw Object.assign(new Error("invalid params"), { code: -32602 });
    return normal(args);
  });
  const session = await create();
  expect(await session.action().read(0n)).toBe(slotHex(99n));
  expect(mocks.request).toHaveBeenCalledWith({
    method: "eth_getStorageAt",
    params: [address, slotHex(0n), "0xa"],
  });
});
it("does not retry archive errors as latest or expose endpoint credentials", async () => {
  const normal = mocks.request.getMockImplementation()!;
  mocks.request.mockImplementation(async (args) => {
    if (args.method === "eth_getStorageAt")
      throw new Error(
        "missing trie node https://rpc.example/private?key=secret-token"
      );
    return normal(args);
  });
  const session = await create();
  await expect(session.action().read(0n)).rejects.toThrow(
    "historical-state availability"
  );
  try {
    await session.action().read(0n);
  } catch (error) {
    expect(String(error)).not.toContain("secret-token");
  }
  const reads = mocks.request.mock.calls.filter(
    ([a]) => a.method === "eth_getStorageAt"
  );
  expect(reads).toHaveLength(2);
  expect(reads.every(([a]) => typeof a.params[2] === "object")).toBe(true);
});
it("does not mistake missing historical state for hash-selector incompatibility", () => {
  expect(
    rejectsHashSelector({ code: -32000, message: "missing trie node" })
  ).toBe(false);
  expect(rejectsHashSelector({ cause: { code: -32602 } })).toBe(true);
});
