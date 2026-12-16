import { readFileSync } from "node:fs";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { hexToBytes } from "viem";
import { inferStorageScope, inferredScope } from "./inference";
import { recoverStorage } from "./laymark";
import { slotHex } from "./model";

beforeEach(() => {
  vi.stubGlobal("location", { origin: "https://storage.eth.sh" });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("runs the pinned browser module on a public uint256 getter without Vyper tables", async () => {
  const fetchAsset = vi.fn(
    async (url: string) =>
      new Response(readFileSync("public" + new URL(url).pathname))
  );
  vi.stubGlobal("fetch", fetchAsset);
  // Solidity selector dispatch for a single getter that reads slot 0.
  const code = hexToBytes(
    "0x6080604052348015600e575f5ffd5b50600436106026575f3560e01c80633fa4f24514602a575b5f5ffd5b60305f5481565b60405190815260200160405180910390f3"
  );
  const scope = inferredScope(JSON.parse(await recoverStorage(code)));
  expect(scope.layout.storage[0]).toMatchObject({
    slot: "0",
    offset: 0,
    type: "bytes32",
  });
  expect(fetchAsset.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    "/external/laymark/laymark.wasm",
  ]);
});
it("rejects modified assets before compilation", async () => {
  vi.stubGlobal("fetch", async () => new Response("changed"));
  await expect(recoverStorage(new Uint8Array([1]))).rejects.toThrow(
    "integrity"
  );
});
it("preserves packing and only shows raw container words", () => {
  const field = {
    slot: slotHex(1n),
    width: 20,
    offset: 12,
    kind: "scalar" as const,
  };
  const scope = inferredScope({
    truncated: true,
    variables: [
      field,
      { slot: slotHex(2n), width: 32, offset: 0, kind: "map" },
      { slot: slotHex(3n), width: 32, offset: 0, kind: "dyn_array" },
      { slot: slotHex(4n), width: 32, offset: 0, kind: "bytes" },
    ],
  });
  expect(scope).toMatchObject({ truncated: true, provenance: "inferred" });
  expect(scope.layout.storage[0]).toMatchObject({
    offset: 12,
    type: "bytes20",
  });
  expect(scope.layout.storage.map(({ label }) => label)).toEqual([
    "Variable #1",
    "Mapping #2",
    "Array #3 (length)",
    "Bytes/string #4",
  ]);
  expect(scope.layout.types.bytes32.encoding).toBe("inplace");
  expect(() =>
    inferredScope({ truncated: false, variables: [{ ...field, width: 21 }] })
  ).toThrow();
  expect(() => inferredScope({ truncated: false, variables: [] })).toThrow();
});
it("terminates cancelled and timed out workers", async () => {
  vi.useFakeTimers();
  const terminate = vi.fn();
  vi.stubGlobal(
    "Worker",
    class {
      terminate = terminate;
      postMessage() {}
    }
  );
  const controller = new AbortController();
  const pending = inferStorageScope("0x6000", controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  const slow = inferStorageScope("0x6000", new AbortController().signal);
  vi.advanceTimersByTime(10000);
  await expect(slow).rejects.toThrow("timed out");
  expect(terminate).toHaveBeenCalledTimes(2);
});

it("checks and loads the pinned name tables on Vyper dispatch", async () => {
  const fetchAsset = vi.fn(
    async (url: string) =>
      new Response(readFileSync("public" + new URL(url).pathname))
  );
  vi.stubGlobal("fetch", fetchAsset);
  await recoverStorage(hexToBytes("0x600436101561000a57005b00"));
  expect(fetchAsset.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    "/external/laymark/laymark.wasm",
    "/external/laymark/names.bin",
  ]);
});
