import { expect, it, vi } from "vitest";
import encoded from "./examples/layouts.v1.json";
const mock = vi.hoisted(() => ({ hash: "" }));
vi.mock("viem", async (original) => ({
  ...(await original<typeof import("viem")>()),
  keccak256: () => mock.hash,
}));
import { resolveStorageLayout } from "./layout";
it("uses a code-matched local layout without fetching metadata", async () => {
  const entry = encoded.examples[0];
  mock.hash = entry.runtimeHash;
  const fetcher = vi.fn();
  const artifact = await resolveStorageLayout({
    chainId: 1,
    address: entry.codeAddress,
    runtime: "0x6000",
    signal: new AbortController().signal,
    fetcher,
  });
  expect(artifact.name).toBe("Uni");
  expect(artifact.runtimeBytecode).toBe("0x6000");
  expect(fetcher).not.toHaveBeenCalled();
});
it("falls back to normal metadata discovery when deployed code changes", async () => {
  mock.hash = `0x${"f".repeat(64)}`;
  const fetcher = vi.fn(async () =>
    Response.json({ error: "Layout unavailable" }, { status: 404 })
  );
  await expect(
    resolveStorageLayout({
      chainId: 1,
      address: encoded.examples[0].codeAddress,
      runtime: "0x6001",
      signal: new AbortController().signal,
      fetcher,
    })
  ).rejects.toThrow("Layout unavailable");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
