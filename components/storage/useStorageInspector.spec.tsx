// @vitest-environment jsdom
import { act, renderHook, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StorageReadSession, type StorageRpc } from "@/lib/storage/reader";
import { slotHex, type LayoutArtifact } from "@/lib/storage/model";
import { keccak256, encodeAbiParameters } from "viem";
import { getEIP1967StorageSlot } from "@/lib/storageSlots";
import { parseStorageLayout } from "@/lib/storage/schema";
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  layout: vi.fn(),
  infer: vi.fn(),
  saved: { ready: true, revision: 0 },
  ready: vi.fn(async () => {}),
  getBlock: vi.fn(),
}));
vi.mock("@/lib/customChains/store", () => ({
  useCustomChains: () => mocks.saved,
  waitForCustomChains: mocks.ready,
}));
vi.mock("@/lib/publicClient", () => ({
  getPublicClient: () => ({ getBlock: mocks.getBlock }),
}));
vi.mock("@/lib/nameResolution", () => ({
  resolveNameToAddress: async () => null,
}));
vi.mock("@/lib/storage/browser", () => ({
  createBrowserStorageSession: (...args: unknown[]) => mocks.create(...args),
}));
vi.mock("@/lib/storage/inference", () => ({
  inferStorageScope: (...args: unknown[]) => mocks.infer(...args),
}));
vi.mock("@/lib/storage/layout", () => ({
  resolveStorageLayout: (...args: unknown[]) => mocks.layout(...args),
  discoverStorageNamespaces: async (artifact: LayoutArtifact) => artifact,
}));
import { useStorageInspector } from "./useStorageInspector";
const address = "0x1111111111111111111111111111111111111111";
const layout = parseStorageLayout({
  storage: [
    { label: "counter", slot: "0", offset: 0, type: "u" },
    { label: "balances", slot: "1", offset: 0, type: "m" },
  ],
  types: {
    u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
    a: { label: "address", encoding: "inplace", numberOfBytes: "20" },
    m: {
      label: "mapping(address => uint256)",
      encoding: "mapping",
      numberOfBytes: "32",
      key: "a",
      value: "u",
    },
  },
});
let rpc: StorageRpc;
beforeEach(() => {
  window.history.replaceState(null, "", "/storage");
  mocks.saved = { ready: true, revision: 0 };
  rpc = {
    chainId: async () => 1,
    block: async (number = 10n) => ({ number, hash: slotHex(number) }),
    code: async () => "0x6000",
    word: vi.fn(async (_a, slot) =>
      slot === slotHex(0n) ? slotHex(5n) : slotHex(0n)
    ),
  };
  mocks.create.mockReset();
  mocks.layout.mockReset();
  mocks.infer.mockReset().mockRejectedValue(new Error("Inference unavailable"));
  mocks.getBlock.mockImplementation(async ({ blockNumber = 10n }) => ({
    number: blockNumber,
    timestamp: blockNumber * 10n,
  }));
  mocks.create.mockImplementation((options) =>
    StorageReadSession.create({ ...options, rpc })
  );
  mocks.layout.mockImplementation(async () => ({
    version: 1,
    chainId: 1,
    address,
    name: "Fixture",
    runtimeMatch: "exact_match",
    runtimeBytecode: "0x6000",
    scopes: [
      { id: "root", label: "Root", root: "0", provenance: "sourcify", layout },
    ],
    warnings: [],
  }));
});
afterEach(cleanup);
async function ready() {
  const hook = renderHook(() => useStorageInspector());
  await act(async () => {
    await hook.result.current.inspect({ chainId: 1, address, view: "map" });
  });
  return hook;
}
it("reads root values and distinguishes a mapping container from decoded scalars", async () => {
  const hook = await ready();
  expect(mocks.infer).not.toHaveBeenCalled();
  expect(hook.result.current.rows[0].value?.value).toBe("5");
  expect(hook.result.current.rows[1].value?.kind).toBe("mapping");
  expect(rpc.word).toHaveBeenCalledTimes(1);
});
it("opens indexed paths only for matching executed code and physical derivation", async () => {
  const hook = await ready();
  const codeHash = keccak256("0x6000");
  const slot = keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }],
      [address, 1n]
    )
  );
  const path = { declaration: 1, steps: [{ kind: "key", key: address }] };
  await act(async () => {
    await hook.result.current.openObservedPath(
      path,
      "root",
      slotHex(99n),
      slot
    );
  });
  expect(hook.result.current.error).toContain("different code/scope");
  await act(async () => {
    await hook.result.current.openObservedPath(
      path,
      "root",
      codeHash,
      slotHex(77n)
    );
  });
  expect(hook.result.current.error).toContain("different slot");
  await act(async () => {
    await hook.result.current.openObservedPath(path, "root", codeHash, slot);
  });
  expect(hook.result.current.selected?.location.slot).toBe(BigInt(slot));
  expect(hook.result.current.selected?.value?.value).toBe("0");
  expect(hook.result.current.view).toBe("table");
  act(() => {
    hook.result.current.setManual(JSON.stringify(layout));
  });
  await act(async () => {
    await hook.result.current.applyManual();
  });
  await act(async () => {
    await hook.result.current.openObservedPath(path, "root", codeHash, slot);
  });
  expect(hook.result.current.inspection?.scope?.provenance).toBe("manual");
  expect(hook.result.current.selected?.location.slot).toBe(BigInt(slot));
  expect(hook.result.current.error).toBe("");
});
it("exposes pinned raw access during metadata loading and preserves an explicit manual scope", async () => {
  let release!: (value: LayoutArtifact) => void;
  const automatic = mocks.layout.getMockImplementation()!;
  mocks.layout.mockImplementationOnce(
    () =>
      new Promise<LayoutArtifact>((resolve) => {
        release = resolve;
      })
  );
  const hook = renderHook(() => useStorageInspector());
  let pending!: Promise<void>;
  act(() => {
    pending = hook.result.current.inspect({ chainId: 1, address, view: "map" });
  });
  await waitFor(() =>
    expect(hook.result.current.inspection?.session).toBeDefined()
  );
  expect(hook.result.current.inspection?.scope).toBeUndefined();
  act(() => {
    hook.result.current.setRawSlot("0");
  });
  await act(async () => {
    await hook.result.current.rawRead();
  });
  expect(hook.result.current.rawRows[0].value?.raw).toBe(slotHex(5n));
  act(() => {
    hook.result.current.setManual(JSON.stringify(layout));
  });
  await act(async () => {
    await hook.result.current.applyManual();
  });
  expect(hook.result.current.inspection?.scope?.provenance).toBe("manual");
  await act(async () => {
    release(await automatic());
    await pending;
  });
  expect(hook.result.current.inspection?.scope?.provenance).toBe("manual");
});
it("resolves the shared UTC date target before pinning a storage read session", async () => {
  const hook = renderHook(() => useStorageInspector());
  act(() => {
    hook.result.current.setTargetMode("time");
    hook.result.current.setTargetTime("1970-01-01T00:00:55");
  });
  await act(async () => {
    await hook.result.current.inspect({ chainId: 1, address, view: "map" });
  });
  expect(hook.result.current.inspection?.session.identity.block.number).toBe(
    5n
  );
  expect(mocks.ready).toHaveBeenCalled();
});
it("compares a selected physical location without changing the active snapshot", async () => {
  const hook = await ready();
  act(() => {
    hook.result.current.choose(hook.result.current.rows[0]);
    hook.result.current.setCompareBlock("5");
  });
  await act(async () => {
    await hook.result.current.compareSelection();
  });
  expect(hook.result.current.comparison?.before.block.number).toBe("5");
  expect(hook.result.current.comparison?.after.block.number).toBe("10");
  expect(hook.result.current.inspection?.session.identity.block.number).toBe(
    10n
  );
});
it("does not let a delayed child lookup overwrite a newer root selection", async () => {
  const hook = await ready();
  let complete!: (word: `0x${string}`) => void;
  vi.mocked(rpc.word).mockImplementation(
    async () =>
      new Promise((resolve) => {
        complete = resolve;
      })
  );
  act(() => hook.result.current.choose(hook.result.current.rows[1]));
  let pending!: Promise<void>;
  act(() => {
    pending = hook.result.current.explore({
      kind: "key",
      key: "0x0000000000000000000000000000000000000000",
    });
  });
  await waitFor(() => expect(complete).toBeTypeOf("function"));
  act(() => hook.result.current.choose(hook.result.current.rows[0]));
  await act(async () => {
    complete(slotHex(0n));
    await pending;
  });
  expect(hook.result.current.selected?.location.label).toBe("counter");
  expect(hook.result.current.recent).toHaveLength(0);
});
it("retains successful lookup paths and navigates back to their root", async () => {
  const hook = await ready();
  act(() => hook.result.current.choose(hook.result.current.rows[1]));
  await act(async () => {
    await hook.result.current.explore({
      kind: "key",
      key: "0x0000000000000000000000000000000000000000",
    });
  });
  expect(hook.result.current.selected?.value?.value).toBe("0");
  expect(hook.result.current.recent).toHaveLength(1);
  expect(hook.result.current.selected?.location.declaration).toBe(1);
  await act(async () => {
    await hook.result.current.navigate([]);
  });
  expect(hook.result.current.selected?.location.label).toBe("balances");
});
it("clears snapshot values when saved endpoint settings change", async () => {
  const hook = await ready();
  mocks.saved = { ready: true, revision: 1 };
  hook.rerender();
  expect(hook.result.current.rows).toHaveLength(0);
  expect(hook.result.current.inspection).toBeUndefined();
});
it("rejects oversized raw ranges before scheduling slot reads", async () => {
  const hook = await ready();
  act(() => {
    hook.result.current.setRawSlot("0");
    hook.result.current.setRawEnd("256");
  });
  await act(async () => {
    await hook.result.current.rawRead();
  });
  expect(hook.result.current.error).toContain("at most 256");
  expect(rpc.word).toHaveBeenCalledTimes(1);
});
it("restores typed mapping paths from fragment shares after settings are ready", async () => {
  const path = {
    version: 1,
    scope: "root",
    declaration: 1,
    steps: [{ kind: "key", key: "0x0000000000000000000000000000000000000000" }],
  };
  window.history.replaceState(
    null,
    "",
    `/storage?address=${address}&chainId=1#${new URLSearchParams({ path: JSON.stringify(path) })}`
  );
  const hook = renderHook(() => useStorageInspector());
  await waitFor(() =>
    expect(hook.result.current.selected?.value?.value).toBe("0")
  );
  expect(hook.result.current.selected?.location.path).toHaveLength(1);
});

it("keeps overlapping proxy declarations separate and compares using the owner's code", async () => {
  const implementation = "0x2222222222222222222222222222222222222222";
  const original = mocks.layout.getMockImplementation()!;
  rpc.code = vi.fn(async (a, block) =>
    a === address ? "0xf4" : block.number < 10n ? "0x6002" : "0x6001"
  );
  vi.mocked(rpc.word).mockImplementation(async (a, slot) => {
    expect(a).toBe(address);
    return BigInt(slot) === getEIP1967StorageSlot("implementation")
      ? `0x${"0".repeat(24)}${implementation.slice(2)}`
      : slotHex(5n);
  });
  mocks.layout.mockImplementation(async (input) => {
    const artifact = await original();
    return {
      ...artifact,
      address: input.address,
      runtimeBytecode: input.runtime,
      name: input.address === address ? "ProxyOwner" : "Implementation",
      scopes: [
        {
          ...artifact.scopes[0],
          layout: {
            ...layout,
            storage: [
              {
                ...layout.storage[0],
                label:
                  input.address === address
                    ? "proxyCounter"
                    : "implementationCounter",
              },
            ],
          },
        },
      ],
    };
  });
  const hook = await ready();
  expect(hook.result.current.rows[0].location.label).toBe(
    "implementationCounter"
  );
  await act(async () => {
    await hook.result.current.loadProxyLayout();
  });
  expect(hook.result.current.activeArtifact?.name).toBe("ProxyOwner");
  expect(hook.result.current.inspection?.scope?.id).toBe("owner:root");
  expect(hook.result.current.availableScopes.map((s) => s.id)).toEqual([
    "root",
    "owner:root",
  ]);
  expect(hook.result.current.rows[0].location.label).toBe("proxyCounter");
  await act(async () => {
    await hook.result.current.openObservedPath(
      { declaration: 0, steps: [] },
      "root",
      keccak256("0xf4"),
      slotHex(0n)
    );
  });
  expect(hook.result.current.error).toBe("");
  expect(hook.result.current.selected?.location.label).toBe("proxyCounter");
  await act(async () => {
    await hook.result.current.compareSelection(
      hook.result.current.rows[0],
      hook.result.current.inspection,
      "9"
    );
  });
  expect(hook.result.current.comparison?.before.codeAddress).toBe(address);
  expect(hook.result.current.comparison?.before.scope?.id).toBe("owner:root");
  expect(
    hook.result.current.comparison?.before.interpretations[0].location.label
  ).toBe("proxyCounter");
  await act(async () => {
    await hook.result.current.chooseScope("root");
  });
  expect(hook.result.current.rows[0].location.label).toBe(
    "implementationCounter"
  );
  expect(hook.result.current.activeArtifact?.name).toBe("Implementation");
});
it("restores a shared proxy owner scope without conflating its root with implementation storage", async () => {
  const implementation = "0x2222222222222222222222222222222222222222";
  rpc.code = async (a) => (a === address ? "0xf4" : "0x6000");
  vi.mocked(rpc.word).mockImplementation(async (_a, slot) =>
    BigInt(slot) === getEIP1967StorageSlot("implementation")
      ? `0x${"0".repeat(24)}${implementation.slice(2)}`
      : slotHex(5n)
  );
  const hook = renderHook(() => useStorageInspector());
  await act(async () => {
    await hook.result.current.inspect({
      chainId: 1,
      address,
      view: "map",
      path: { scope: "owner:root", declaration: 0, steps: [] },
    });
  });
  expect(hook.result.current.inspection?.scope?.id).toBe("owner:root");
  expect(hook.result.current.selected?.value?.value).toBe("5");
  expect(mocks.layout.mock.calls.map((args) => args[0].address)).toEqual([
    implementation,
    address,
  ]);
});
it("pages and searches declarations without eagerly reading the rest of the layout", async () => {
  const original = mocks.layout.getMockImplementation()!;
  mocks.layout.mockImplementation(async () => {
    const artifact = await original();
    return {
      ...artifact,
      scopes: [
        {
          ...artifact.scopes[0],
          layout: {
            types: { u: layout.types.u },
            storage: Array.from({ length: 121 }, (_, i) => ({
              label: i === 120 ? "privateSecret" : `field${i}`,
              slot: String(i),
              offset: 0,
              type: "u",
            })),
          },
        },
      ],
    };
  });
  const hook = await ready();
  expect(hook.result.current.rows).toHaveLength(50);
  expect(rpc.word).toHaveBeenCalledTimes(50);
  await act(async () => {
    await hook.result.current.loadDeclarations(1);
  });
  expect(hook.result.current.rows[0].location.slot).toBe(50n);
  expect(rpc.word).toHaveBeenCalledTimes(100);
  await act(async () => {
    await hook.result.current.loadDeclarations(0, "privateSecret");
  });
  expect(hook.result.current.rows).toHaveLength(1);
  expect(hook.result.current.rows[0].location.slot).toBe(120n);
  expect(rpc.word).toHaveBeenCalledTimes(101);
  await act(async () => {
    await hook.result.current.loadDeclarations(1, "privateSecret");
  });
  expect(hook.result.current.error).toContain("outside");
  expect(rpc.word).toHaveBeenCalledTimes(101);
});
it("browses packed dynamic arrays in bounded pages and retains the parent selection", async () => {
  const original = mocks.layout.getMockImplementation()!;
  mocks.layout.mockImplementation(async () => ({
    ...(await original()),
    scopes: [
      {
        id: "root",
        label: "Root",
        root: "0",
        provenance: "sourcify",
        layout: parseStorageLayout({
          storage: [{ label: "items", slot: "0", offset: 0, type: "a" }],
          types: {
            u: { label: "uint16", encoding: "inplace", numberOfBytes: "2" },
            a: {
              label: "uint16[]",
              encoding: "dynamic_array",
              numberOfBytes: "32",
              base: "u",
            },
          },
        }),
      },
    ],
  }));
  vi.mocked(rpc.word).mockImplementation(async (_a, slot) =>
    BigInt(slot) === 0n ? slotHex(120n) : slotHex(0n)
  );
  const hook = await ready();
  act(() => {
    hook.result.current.choose(hook.result.current.rows[0]);
  });
  await act(async () => {
    await hook.result.current.browseArray(50n);
  });
  expect(hook.result.current.children).toHaveLength(50);
  expect(hook.result.current.children[0].location.label).toBe("items[50]");
  expect(hook.result.current.children[0].location.offset).toBe(4);
  expect(hook.result.current.selected?.location.label).toBe("items");
  expect(rpc.word).toHaveBeenCalledTimes(5); // length plus four shared packed words
  await act(async () => {
    await hook.result.current.browseArray(100n);
  });
  expect(hook.result.current.children).toHaveLength(20);
  expect(hook.result.current.children[19].location.label).toBe("items[119]");
  await act(async () => {
    await hook.result.current.browseArray(120n);
  });
  expect(hook.result.current.childrenStart).toBe(100n);
});
it("expands long bytes deliberately to 64 KiB and preserves explicit truncation", async () => {
  const original = mocks.layout.getMockImplementation()!;
  mocks.layout.mockImplementation(async () => ({
    ...(await original()),
    scopes: [
      {
        id: "root",
        label: "Root",
        root: "0",
        provenance: "sourcify",
        layout: parseStorageLayout({
          storage: [{ label: "large", slot: "0", offset: 0, type: "b" }],
          types: {
            b: { label: "bytes", encoding: "bytes", numberOfBytes: "32" },
          },
        }),
      },
    ],
  }));
  vi.mocked(rpc.word).mockImplementation(async (_a, slot) =>
    BigInt(slot) === 0n ? slotHex(70000n * 2n + 1n) : slotHex(0n)
  );
  const hook = await ready();
  expect(hook.result.current.rows[0].value?.value).toHaveLength(2 + 4096 * 2);
  expect(rpc.word).toHaveBeenCalledTimes(129);
  act(() => {
    hook.result.current.choose(hook.result.current.rows[0]);
  });
  await act(async () => {
    await hook.result.current.expandBytes();
  });
  expect(hook.result.current.selected?.value?.value).toHaveLength(
    2 + 65536 * 2
  );
  expect(hook.result.current.selected?.value?.truncated).toBe(true);
  expect(hook.result.current.selected?.value?.length).toBe(70000n);
  expect(rpc.word).toHaveBeenCalledTimes(2049);
});

it("keeps raw inspection usable for absent code and unsupported forwarding loops", async () => {
  rpc.code = async () => "0x";
  const hook = await ready();
  expect(hook.result.current.inspection?.session).toBeDefined();
  expect(hook.result.current.notice).toContain("No contract code");
  expect(hook.result.current.view).toBe("raw");
  expect(mocks.layout).not.toHaveBeenCalled();
  await act(async () => {
    await hook.result.current.rawRead({ slot: "0" });
  });
  expect(hook.result.current.rawRows[0].value?.value).toBe(slotHex(5n));
  rpc.code = async () => "0xf4";
  vi.mocked(rpc.word).mockImplementation(async (_a, slot) =>
    BigInt(slot) === getEIP1967StorageSlot("implementation")
      ? `0x${"0".repeat(24)}${address.slice(2)}`
      : slotHex(5n)
  );
  await act(async () => {
    await hook.result.current.inspect({ chainId: 1, address, view: "raw" });
  });
  expect(hook.result.current.inspection?.code.warnings.join(" ")).toContain(
    "loop"
  );
  await act(async () => {
    await hook.result.current.rawRead({ slot: "0" });
  });
  expect(hook.result.current.rawRows[0].value?.value).toBe(slotHex(5n));
});

it("normalizes pasted contract explorer URLs and reads the inferred network", async () => {
  const hook = renderHook(() => useStorageInspector());
  rpc.chainId = async () => 8453;
  act(() => {
    hook.result.current.setAddress(
      `https://basescan.org/address/${address}#code`
    );
  });
  expect(hook.result.current.address).toBe(address);
  expect(hook.result.current.chainId).toBe(8453);
  await act(async () => {
    await hook.result.current.inspect();
  });
  expect(mocks.create.mock.lastCall?.[0]).toMatchObject({
    chainId: 8453,
    address,
  });
  const url = new URL(window.location.href);
  expect(url.searchParams.has("tab")).toBe(false);
  expect(url.searchParams.get("chainId")).toBe("8453");
  expect(url.searchParams.get("address")).toBe(address);
});
it("restores transaction URLs without reading contract storage and keeps the contract network independent", async () => {
  const hash = slotHex(99n);
  window.history.replaceState(
    null,
    "",
    `/storage?tx=${encodeURIComponent(`https://basescan.org/tx/${hash}`)}`
  );
  const hook = renderHook(() => useStorageInspector());
  await waitFor(() => expect(hook.result.current.mode).toBe("transaction"));
  expect(hook.result.current.transactionInput).toEqual({ chainId: 8453, hash });
  expect(mocks.create).not.toHaveBeenCalled();
  act(() => {
    hook.result.current.changeMode("contract");
    hook.result.current.setChainId(10);
  });
  act(() => {
    hook.result.current.changeMode("transaction");
    hook.result.current.updateTransactionUrl({ chainId: 8453, hash });
  });
  expect(hook.result.current.chainId).toBe(10);
  expect(new URL(window.location.href).searchParams.get("chainId")).toBe(
    "8453"
  );
});
it("restores browser navigation between modes and drops malformed transaction query state", async () => {
  const hook = await ready();
  const hash = slotHex(99n);
  act(() => {
    window.history.pushState(
      null,
      "",
      `/storage?tab=transaction&tx=${hash}&chainId=1`
    );
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(hook.result.current.mode).toBe("transaction");
  expect(hook.result.current.inspection).toBeUndefined();
  expect(hook.result.current.transactionInput?.hash).toBe(hash);
  act(() => {
    window.history.pushState(null, "", `/storage?tab=transaction&tx=bad`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(hook.result.current.transactionInput).toBeUndefined();
  expect(hook.result.current.error).toContain("transaction hash");
  act(() => {
    window.history.pushState(
      null,
      "",
      `/storage?tab=contract&chainId=1&address=${address}&block=8`
    );
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await waitFor(() =>
    expect(hook.result.current.inspection?.session.identity.block.number).toBe(
      8n
    )
  );
  expect(hook.result.current.mode).toBe("contract");
});
it("resolves a comparison date to a block while preserving both snapshot and block input", async () => {
  const hook = await ready();
  act(() => {
    hook.result.current.choose(hook.result.current.rows[0]);
    hook.result.current.setCompareBlock("3");
    hook.result.current.setCompareMode("time");
    hook.result.current.setCompareTime("1970-01-01T00:00:55");
  });
  await act(async () => {
    await hook.result.current.compareSelection();
  });
  expect(hook.result.current.comparison?.before.block.number).toBe("5");
  expect(hook.result.current.inspection?.session.identity.block.number).toBe(
    10n
  );
  expect(hook.result.current.compareBlock).toBe("3");
  // Explicit restored block targets remain block targets even when Date is selected.
  await act(async () => {
    await hook.result.current.compareSelection(undefined, undefined, "3");
  });
  expect(hook.result.current.comparison?.before.block.number).toBe("3");
});
it("rejects an invalid comparison date without starting another storage session", async () => {
  const hook = await ready();
  const count = mocks.create.mock.calls.length;
  act(() => {
    hook.result.current.choose(hook.result.current.rows[0]);
    hook.result.current.setCompareMode("time");
    hook.result.current.setCompareTime("2026-02-30T12:00:00");
  });
  await act(async () => {
    await hook.result.current.compareSelection();
  });
  expect(hook.result.current.error).toMatch(/valid date and time/);
  expect(mocks.create).toHaveBeenCalledTimes(count);
});
it("keeps the mapping selected while querying and replacing its result", async () => {
  const hook = await ready();
  act(() => hook.result.current.choose(hook.result.current.rows[1]));
  const root = hook.result.current.selected;
  const first = "0x1111111111111111111111111111111111111111";
  const second = "0x2222222222222222222222222222222222222222";
  await act(async () => {
    await hook.result.current.navigate([{ kind: "key", key: first }], true);
  });
  expect(hook.result.current.selected).toBe(root);
  expect(hook.result.current.queryResult?.location.path).toEqual([
    { kind: "key", key: first },
  ]);
  await act(async () => {
    await hook.result.current.navigate([{ kind: "key", key: second }], true);
  });
  expect(hook.result.current.selected).toBe(root);
  expect(hook.result.current.queryResult?.location.path).toEqual([
    { kind: "key", key: second },
  ]);
  await act(async () => {
    await hook.result.current.compareSelection(
      hook.result.current.queryResult,
      undefined,
      "5"
    );
  });
  expect(hook.result.current.comparison?.slot).toBeDefined();
  act(() => hook.result.current.choose(hook.result.current.rows[0]));
  expect(hook.result.current.queryResult).toBeUndefined();
});
it("updates the view query parameter while preserving the pinned inspection", async () => {
  const hook = await ready();
  const before = new URL(window.location.href);
  for (const view of ["table", "raw", "map"] as const) {
    act(() => hook.result.current.setView(view));
    const url = new URL(window.location.href);
    expect(url.searchParams.get("view")).toBe(view);
    expect(url.searchParams.get("address")).toBe(
      before.searchParams.get("address")
    );
    expect(url.searchParams.get("chainId")).toBe(
      before.searchParams.get("chainId")
    );
    expect(url.searchParams.get("block")).toBe(
      before.searchParams.get("block")
    );
    expect(hook.result.current.inspection?.session.identity.block.number).toBe(
      10n
    );
  }
});
it("persists the Raw subview and reads unselected physical words for its table", async () => {
  const hook = await ready();
  act(() => {
    hook.result.current.setView("raw");
    hook.result.current.setRawTab("custom");
  });
  expect(new URL(window.location.href).searchParams.get("rawTab")).toBe(
    "custom"
  );
  await act(async () => {
    await hook.result.current.rawRead({ slot: "0", end: "15", select: false });
  });
  expect(hook.result.current.rawRows).toHaveLength(16);
  expect(hook.result.current.selected).toBeUndefined();
  act(() => hook.result.current.setRawTab("table"));
  expect(hook.result.current.rawRows).toHaveLength(0);
  expect(new URL(window.location.href).searchParams.has("rawTab")).toBe(false);
});
it("shows a local example map while live reads are pending and clears it on input changes", async () => {
  vi.useFakeTimers();
  try {
    mocks.create.mockImplementationOnce(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true }
          );
        })
    );
    const hook = renderHook(() => useStorageInspector());
    let pending!: Promise<void>;
    act(() => {
      pending = hook.result.current.inspect({
        chainId: 1,
        address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
        view: "map",
      });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(hook.result.current.loading).toBe(true);
    expect(
      hook.result.current.examplePreview?.scopes[0].layout.storage
    ).toHaveLength(9);
    expect(hook.result.current.rows).toHaveLength(0);
    await act(async () => {
      hook.result.current.setAddress(address);
      await pending;
    });
    expect(hook.result.current.examplePreview).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

it("keeps latest snapshots out of the URL and snapshot settings across view and mode changes", async () => {
  const hook = await ready();
  expect(hook.result.current.inspection?.session.identity.block.number).toBe(
    10n
  );
  expect(new URL(window.location.href).searchParams.has("block")).toBe(false);
  expect(hook.result.current.block).toBe("");
  act(() => hook.result.current.setView("raw"));
  act(() => hook.result.current.changeMode("transaction"));
  act(() => hook.result.current.changeMode("contract"));
  expect(new URL(window.location.href).searchParams.has("block")).toBe(false);
  expect(hook.result.current.block).toBe("");
});

it("preserves explicit snapshots but restores latest when navigation omits block", async () => {
  const hook = await ready();
  act(() => hook.result.current.setBlock("8"));
  await act(async () => {
    await hook.result.current.inspect();
  });
  expect(new URL(window.location.href).searchParams.get("block")).toBe("8");
  act(() => hook.result.current.changeMode("transaction"));
  act(() => hook.result.current.changeMode("contract"));
  expect(new URL(window.location.href).searchParams.get("block")).toBe("8");
  act(() => {
    window.history.pushState(null, "", `/storage?chainId=1&address=${address}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await waitFor(() =>
    expect(hook.result.current.inspection?.session.identity.block.number).toBe(
      10n
    )
  );
  expect(hook.result.current.block).toBe("");
  expect(new URL(window.location.href).searchParams.has("block")).toBe(false);
});

it("clears a historical snapshot immediately and reloads latest", async () => {
  const hook = await ready();
  act(() => hook.result.current.setBlock("8"));
  await act(async () => {
    await hook.result.current.inspect();
  });
  expect(hook.result.current.inspection?.session.identity.block.number).toBe(
    8n
  );
  act(() => hook.result.current.clearSnapshot());
  expect(new URL(window.location.href).searchParams.has("block")).toBe(false);
  expect(hook.result.current.block).toBe("");
  expect(hook.result.current.targetTime).toBe("");
  await waitFor(() =>
    expect(hook.result.current.inspection?.session.identity.block.number).toBe(
      10n
    )
  );
  expect(new URL(window.location.href).searchParams.has("block")).toBe(false);
});

it("prefills an address without an inferred network and waits for Inspect", async () => {
  window.history.replaceState(
    null,
    "",
    `/storage?tab=contract&address=${address}`
  );
  const hook = renderHook(() => useStorageInspector());
  await waitFor(() => expect(hook.result.current.address).toBe(address));
  expect(mocks.create).not.toHaveBeenCalled();
  expect(new URL(window.location.href).searchParams.has("chainId")).toBe(false);
  act(() => hook.result.current.setChainId(8453));
  expect(mocks.create).not.toHaveBeenCalled();
  rpc.chainId = async () => 8453;
  await act(async () => {
    await hook.result.current.inspect();
  });
  expect(mocks.create.mock.calls[0][0].chainId).toBe(8453);
});

it("restores a plain transaction hash without autoload or a network in the URL", async () => {
  const hash = slotHex(99n);
  window.history.replaceState(null, "", `/storage?tx=${hash}`);
  const hook = renderHook(() => useStorageInspector());
  await waitFor(() => expect(hook.result.current.mode).toBe("transaction"));
  expect(hook.result.current.transactionInput?.hash).toBe(hash);
  expect(hook.result.current.transactionAutoLoad).toBe(false);
  act(() => hook.result.current.changeMode("contract"));
  act(() => hook.result.current.changeMode("transaction"));
  expect(new URL(window.location.href).searchParams.has("chainId")).toBe(false);
});
it("auto-loads transaction links with an explicit or detected network", async () => {
  const hash = slotHex(99n);
  window.history.replaceState(
    null,
    "",
    `/storage?tx=${encodeURIComponent(`https://basescan.org/tx/${hash}`)}`
  );
  const hook = renderHook(() => useStorageInspector());
  await waitFor(() =>
    expect(hook.result.current.transactionAutoLoad).toBe(true)
  );
  expect(hook.result.current.transactionInput?.chainId).toBe(8453);
});

it("keeps fallback inference outside verified artifacts", async () => {
  mocks.layout.mockRejectedValue(new Error("No verified layout"));
  mocks.infer.mockResolvedValue({
    id: "inferred",
    label: "Inferred",
    root: "0",
    provenance: "inferred",
    truncated: true,
    layout,
  });
  const { result } = await ready();
  expect(mocks.infer).toHaveBeenCalledWith("0x6000", expect.anything());
  expect(result.current.inspection?.scope?.provenance).toBe("inferred");
  expect(result.current.activeArtifact).toBeUndefined();
  expect(result.current.view).toBe("map");
});
it("skips inference on empty code", async () => {
  rpc.code = async () => "0x";
  const { result } = await ready();
  expect(mocks.infer).not.toHaveBeenCalled();
  expect(result.current.view).toBe("raw");
});
it("retains raw storage if inference fails", async () => {
  mocks.layout.mockRejectedValue(new Error("No verified layout"));
  const { result } = await ready();
  expect(result.current.view).toBe("raw");
  expect(result.current.notice).toContain("Inference unavailable");
});

it("keeps packed selections between Map and Table but separates Raw selections", async () => {
  mocks.layout.mockRejectedValue(new Error("No verified layout"));
  mocks.infer.mockResolvedValue({
    id: "inferred",
    provenance: "inferred",
    root: "0",
    layout: parseStorageLayout({
      storage: [
        { label: "Variable #5", slot: "3", offset: 20, type: "bytes8" },
      ],
      types: {
        bytes8: { label: "bytes8", encoding: "inplace", numberOfBytes: "8" },
      },
    }),
  });
  const { result } = await ready();
  act(() => result.current.setView("raw"));
  act(() => result.current.setRawTab("custom"));
  act(() => result.current.setView("map"));
  act(() => result.current.choose(result.current.rows[0]));
  act(() => result.current.setView("table"));
  expect(result.current.selected?.location.offset).toBe(20);
  act(() => result.current.setView("raw"));
  expect(result.current.rawTab).toBe("custom");
  expect(result.current.selected).toBeUndefined();
  await act(async () => result.current.rawRead({ slot: "3" }));
  expect(result.current.selected?.location.type).toBe("bytes32");
  act(() => result.current.setView("map"));
  expect(result.current.selected).toBeUndefined();
});

it("does not restore a layout selection from an old Raw link", async () => {
  const path = { version: 1, scope: "root", declaration: 0, steps: [] };
  window.history.replaceState(
    null,
    "",
    `/storage?address=${address}&chainId=1&view=raw&rawTab=custom#${new URLSearchParams({ path: JSON.stringify(path) })}`
  );
  const { result } = renderHook(() => useStorageInspector());
  await waitFor(() => expect(result.current.rows).toHaveLength(2));
  expect(result.current.selected).toBeUndefined();
});
