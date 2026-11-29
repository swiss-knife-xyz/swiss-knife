import { IDBFactory } from "fake-indexeddb";
import { beforeEach, expect, it, vi } from "vitest";
import { keccak256 } from "viem";
import type { LayoutArtifact } from "./model";
const address = `0x${"22".repeat(20)}`;
const runtime = "0x6000" as const;
const artifact: LayoutArtifact = {
  version: 1,
  name: "Fixture",
  chainId: 1,
  address,
  runtimeBytecode: runtime,
  runtimeMatch: "exact_match",
  scopes: [
    {
      id: "root",
      label: "Root",
      root: "0",
      provenance: "sourcify",
      layout: {
        storage: [{ label: "counter", slot: "0", offset: 0, type: "u" }],
        types: {
          u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
        },
      },
    },
  ],
  warnings: [],
};
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
});
it("reuses a persisted layout after module memory resets and separates changed runtime", async () => {
  const { writeLayoutCache } = await import("./layoutCache");
  await writeLayoutCache(`1:${address}:${keccak256(runtime)}`, artifact);
  vi.resetModules();
  const { resolveStorageLayout } = await import("./layout");
  const fetcher = vi.fn(async () =>
    Response.json({ ...artifact, runtimeBytecode: "0x6001" })
  );
  const result = await resolveStorageLayout({
    chainId: 1,
    address,
    runtime,
    signal: new AbortController().signal,
    fetcher,
  });
  expect(result.scopes[0].layout.storage[0].label).toBe("counter");
  expect(fetcher).not.toHaveBeenCalled();
  await resolveStorageLayout({
    chainId: 1,
    address,
    runtime: "0x6001",
    signal: new AbortController().signal,
    fetcher,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("shares pending requests while allowing one slot to collapse independently", async () => {
  const { resolveStorageLayout } = await import("./layout");
  let release!: (response: Response) => void;
  const fetcher = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      })
  );
  const first = new AbortController();
  const one = resolveStorageLayout({
    chainId: 1,
    address,
    runtime,
    signal: first.signal,
    fetcher,
  });
  const rejected = expect(one).rejects.toThrow();
  const two = resolveStorageLayout({
    chainId: 1,
    address,
    runtime,
    signal: new AbortController().signal,
    fetcher,
  });
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  first.abort();
  release(Response.json(artifact));
  await rejected;
  expect((await two).address).toBe(address);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("ignores a cache entry whose code association does not match", async () => {
  const { writeLayoutCache, readLayoutCache } = await import("./layoutCache");
  await writeLayoutCache("wrong", artifact);
  expect(await readLayoutCache("wrong", 1, address, "0x6001")).toBeUndefined();
});
