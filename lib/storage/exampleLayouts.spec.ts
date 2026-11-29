import { afterEach, expect, it, vi } from "vitest";
import encoded from "./examples/layouts.v1.json";
import {
  storageExampleLayout,
  storageExamplePreview,
  storageExampleTransition,
  storageExamples,
} from "./exampleLayouts";
afterEach(() => vi.useRealTimers());
it("ships validated layouts for every example without saved slot values or bytecode", () => {
  expect(storageExamples.map((example) => example.title)).toEqual([
    "UNI",
    "Aave V3 Pool",
    "Uniswap V4 PoolManager",
  ]);
  for (const example of encoded.examples) {
    expect(Object.keys(example.artifact).sort()).toEqual(
      [
        "version",
        "chainId",
        "address",
        "name",
        "runtimeMatch",
        "compiler",
        "scopes",
        "warnings",
        "notes",
      ].sort()
    );
    expect(example.runtimeHash).toMatch(/^0x[\da-f]{64}$/);
    const preview = storageExamplePreview(1, example.address.toUpperCase());
    expect(preview?.scopes[0].layout.storage.length).toBeGreaterThan(0);
    for (const scope of preview!.scopes)
      for (const declaration of scope.layout.storage) {
        expect(declaration).not.toHaveProperty("value");
        expect(declaration).not.toHaveProperty("raw");
      }
    expect(
      storageExampleLayout(1, example.codeAddress, "0x6000")
    ).toBeUndefined();
  }
  expect(
    storageExamplePreview(8453, storageExamples[0].address)
  ).toBeUndefined();
});
it("shows the example preview after 450 ms and cancels a stale transition", async () => {
  vi.useFakeTimers();
  const show = vi.fn();
  const controller = new AbortController();
  const pending = storageExampleTransition(controller.signal, show);
  await vi.advanceTimersByTimeAsync(449);
  expect(show).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(show).toHaveBeenCalledTimes(1);
  const stale = new AbortController();
  const cancelled = storageExampleTransition(stale.signal, show);
  stale.abort();
  await cancelled;
  await vi.advanceTimersByTimeAsync(1000);
  expect(show).toHaveBeenCalledTimes(1);
});
