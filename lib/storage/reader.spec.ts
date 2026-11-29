import { describe, expect, it, vi } from "vitest";
import { StorageReadSession, type StorageRpc } from "./reader";
import { slotHex } from "./model";

const address = "0x1111111111111111111111111111111111111111";
function fixture() {
  const signal = new AbortController();
  const rpc: StorageRpc = {
    chainId: vi.fn(async () => 1),
    block: vi.fn(async () => ({ number: 10n, hash: slotHex(10n) })),
    word: vi.fn(async (_a, slot) => slot),
    code: vi.fn(async () => "0x6000" as const),
  };
  const create = (
    overrides: Partial<Parameters<typeof StorageReadSession.create>[0]> = {}
  ) =>
    StorageReadSession.create({
      rpc,
      chainId: 1,
      address,
      endpoint: "session:1",
      signal: signal.signal,
      ...overrides,
    });
  return { rpc, signal, create };
}
describe("storage read session isolation", () => {
  it("rejects queued reads when a concurrent canonical check invalidates the session", async () => {
    const f = fixture();
    let complete!: (word: `0x${string}`) => void;
    vi.mocked(f.rpc.word).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        })
    );
    const session = await f.create({ concurrency: 1 });
    const action = session.action();
    const results = Promise.allSettled([
      action.read(0n),
      action.read(1n),
      action.read(2n),
    ]);
    await vi.waitFor(() => expect(complete).toBeTypeOf("function"));
    vi.mocked(f.rpc.block).mockResolvedValue({
      number: 10n,
      hash: slotHex(11n),
    });
    await expect(session.assertCanonical()).rejects.toThrow("reorganized");
    complete(slotHex(0n));
    expect(
      (await results).every((result) => result.status === "rejected")
    ).toBe(true);
  });
  it("coalesces shared-slot reads across actions", async () => {
    const f = fixture();
    const session = await f.create();
    const a = session.action();
    expect(await Promise.all([a.read(0n), a.read(0n)])).toEqual([
      slotHex(0n),
      slotHex(0n),
    ]);
    await a.finish();
    expect(await session.action().read(0n)).toBe(slotHex(0n));
    expect(f.rpc.word).toHaveBeenCalledTimes(1);
    await expect(a.read(1n)).rejects.toThrow("finished");
  });
  it("enforces unique-read budgets before scheduling work", async () => {
    const f = fixture();
    const session = await f.create();
    const action = session.action(1);
    await action.read(0n);
    await action.read(0n);
    await expect(action.read(1n)).rejects.toThrow("Read limit");
    expect(action.requested).toBe(1);
    expect(f.rpc.word).toHaveBeenCalledTimes(1);
  });
  it("does not cache failed reads as zero or poison successful slots", async () => {
    const f = fixture();
    vi.mocked(f.rpc.word).mockRejectedValueOnce(
      new Error("Archive state unavailable")
    );
    const session = await f.create();
    const a = session.action();
    await expect(a.read(5n)).rejects.toThrow("Archive");
    expect(await a.read(0n)).toBe(slotHex(0n));
    expect(await a.read(5n)).toBe(slotHex(5n));
  });
  it("rejects wrong chain before reading state", async () => {
    const f = fixture();
    vi.mocked(f.rpc.chainId).mockResolvedValue(31337);
    await expect(f.create()).rejects.toThrow("different chain");
    expect(f.rpc.word).not.toHaveBeenCalled();
  });
  it("rejects reorganized snapshots and invalidates cached values", async () => {
    const f = fixture();
    const session = await f.create();
    const action = session.action();
    await action.read(0n);
    vi.mocked(f.rpc.block).mockResolvedValue({
      number: 10n,
      hash: slotHex(11n),
    });
    await expect(action.finish()).rejects.toThrow("reorganized");
    await expect(session.action().read(0n)).rejects.toThrow("Snapshot changed");
  });
  it("discards an in-flight result after cancellation", async () => {
    const f = fixture();
    let complete!: (v: `0x${string}`) => void;
    vi.mocked(f.rpc.word).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        })
    );
    const session = await f.create();
    const result = session.action().read(0n);
    await vi.waitFor(() => expect(complete).toBeTypeOf("function"));
    f.signal.abort();
    complete(slotHex(0n));
    await expect(result).rejects.toThrow();
  });
  it("bounds transport concurrency and pins every request to the selected block", async () => {
    const f = fixture();
    let active = 0;
    let peak = 0;
    vi.mocked(f.rpc.word).mockImplementation(async (_address, slot, block) => {
      expect(block).toEqual({ number: 10n, hash: slotHex(10n) });
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      return slot;
    });
    const session = await f.create({ concurrency: 2 });
    const action = session.action();
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => action.read(BigInt(i)))
    );
    expect(peak).toBe(2);
  });
  it("keeps same-chain fork sessions separate", async () => {
    const f = fixture();
    const publicSession = await f.create();
    await publicSession.action().read(0n);
    vi.mocked(f.rpc.word).mockResolvedValue(slotHex(99n));
    const fork = await f.create({ endpoint: "session:2" });
    expect(await fork.action().read(0n)).toBe(slotHex(99n));
    expect(await publicSession.action().read(0n)).toBe(slotHex(0n));
  });
  it("rejects malformed RPC values rather than decoding truncated words", async () => {
    const f = fixture();
    vi.mocked(f.rpc.word).mockResolvedValue("0x0");
    await expect((await f.create()).action().read(0n)).rejects.toThrow(
      "invalid storage word"
    );
  });
});
