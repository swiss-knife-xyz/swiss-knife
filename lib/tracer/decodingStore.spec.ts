import { expect, it, vi } from "vitest";
import { createTraceDecodeStore } from "./decodingStore";
import { normalizeTrace } from "./model";
import type { DecodedTraceCall } from "./decode";
const call = (id: string) => ({
  ...normalizeTrace({
    type: "CALL",
    from: `0x${"11".repeat(20)}`,
    to: `0x${"11".repeat(20)}`,
    input: "0x",
  }).call,
  id,
});
const result: DecodedTraceCall = {
  input: null,
  inputInferred: false,
  revert: null,
  logs: {},
  note: "",
};
async function flush() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
it("serves predecoded entries without loading a decoder and allows explicit ABI replacement", async () => {
  const decode = vi.fn(async () => ({ ...result, note: "override" }));
  const loader = vi.fn(async () => ({ createTraceDecoder: () => ({ decode, setAbi: vi.fn() }) }));
  const frame = call("0");
  const store = createTraceDecodeStore(1, {}, loader, { "0": { status: "ready", data: result } });
  expect(store.getSnapshot().completed).toBe(1);
  const unsubscribe = store.subscribe(() => {});
  store.enqueue([frame]);
  await flush();
  expect(loader).not.toHaveBeenCalled();
  expect(store.getSnapshot().entries["0"].data).toBe(result);
  await store.setAbi(frame.to!, ["function f()"]);
  await flush();
  expect(decode).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot().entries["0"].data?.note).toBe("override");
  unsubscribe();
});
it("bounds decoding concurrency, deduplicates requests and pauses abandoned queues", async () => {
  const pending: Array<(data: DecodedTraceCall) => void> = [];
  const decode = vi.fn(
    () => new Promise<DecodedTraceCall>((resolve) => pending.push(resolve))
  );
  const setAbi = vi.fn();
  const loader = vi.fn(async () => ({
    createTraceDecoder: () => ({ decode, setAbi }),
  }));
  const store = createTraceDecodeStore(1, {}, loader);
  const unsubscribe = store.subscribe(() => {});
  store.enqueue([call("0"), call("1"), call("2"), call("3"), call("4")]);
  store.enqueue([call("0")]);
  await flush();
  expect(decode).toHaveBeenCalledTimes(3);
  pending[0](result);
  await flush();
  expect(decode).toHaveBeenCalledTimes(4);
  unsubscribe();
  for (const resolve of pending) resolve(result);
  await flush();
  expect(decode).toHaveBeenCalledTimes(4);
  expect(store.getSnapshot().entries["4"].status).toBe("queued");
  const again = store.subscribe(() => {});
  await flush();
  expect(decode).toHaveBeenCalledTimes(5);
  pending[4](result);
  await flush();
  again();
  expect(store.getSnapshot().completed).toBe(5);
});
it("rejects stale decoding results after applying an ABI override", async () => {
  const pending: Array<(data: DecodedTraceCall) => void> = [];
  const decode = vi.fn(
    () => new Promise<DecodedTraceCall>((resolve) => pending.push(resolve))
  );
  const setAbi = vi.fn();
  const store = createTraceDecodeStore(1, {}, async () => ({
    createTraceDecoder: () => ({ decode, setAbi }),
  }));
  const unsubscribe = store.subscribe(() => {});
  store.enqueue([call("0")]);
  await flush();
  await store.setAbi(`0x${"11".repeat(20)}`, ["function f()"]);
  await flush();
  expect(setAbi).toHaveBeenCalledTimes(1);
  pending[0]({ ...result, note: "old ABI" });
  await flush();
  expect(store.getSnapshot().entries["0"].data?.note).not.toBe("old ABI");
  pending[1]({ ...result, note: "provided ABI" });
  await flush();
  expect(store.getSnapshot().entries["0"].data?.note).toBe("provided ABI");
  unsubscribe();
});
it("keeps other contracts' decoded results when a single ABI is overridden", async () => {
  const decode = vi.fn(async () => result);
  const store = createTraceDecodeStore(1, {}, async () => ({
    createTraceDecoder: () => ({ decode, setAbi: vi.fn() }),
  }));
  const unsubscribe = store.subscribe(() => {});
  store.enqueue([call("0"), { ...call("1"), to: `0x${"22".repeat(20)}` }]);
  await flush();
  const unrelated = store.getSnapshot().entries["1"];
  await store.setAbi(`0x${"11".repeat(20)}`, ["function f()"]);
  await flush();
  expect(decode).toHaveBeenCalledTimes(3);
  expect(store.getSnapshot().entries["1"]).toBe(unrelated);
  unsubscribe();
});

it("batches cached decoding updates and yields between groups of calls", async () => {
  vi.useFakeTimers();
  try {
    const decode = vi.fn(async () => result);
    const store = createTraceDecodeStore(1, {}, async () => ({
      createTraceDecoder: () => ({ decode, setAbi: vi.fn() }),
    }));
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const initial = store.getSnapshot();
    store.enqueue(Array.from({ length: 100 }, (_, i) => call(String(i))));
    await flush();
    expect(decode.mock.calls.length).toBeLessThan(100);
    await vi.runAllTimersAsync();
    expect(store.getSnapshot().completed).toBe(100);
    expect(initial.entries).toEqual({});
    expect(listener.mock.calls.length).toBeLessThan(10);
    unsubscribe();
  } finally {
    vi.useRealTimers();
  }
});
