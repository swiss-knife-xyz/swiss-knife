// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import { slotHex } from "@/lib/storage/model";
import type { StorageTransactionDocument } from "@/lib/storage/transaction";
const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  prestate: vi.fn(),
  getWitness: undefined as
    | undefined
    | ((signal: AbortSignal) => Promise<unknown>),
  rows: {} as Record<string, unknown>,
  saved: { ready: true, revision: 0 },
}));
vi.mock("@/lib/customChains/store", () => ({
  useCustomChains: () => mocks.saved,
}));
vi.mock("@/lib/storage/transactionBrowser", () => ({
  fetchStorageTransaction: mocks.fetch,
  fetchStorageJournal: vi.fn(),
  fetchStoragePrestate: mocks.prestate,
}));
vi.mock("@/components/NetworkSelect", () => ({
  NetworkSelect: ({
    chainId,
    onChange,
    ariaLabel,
  }: {
    chainId: number;
    onChange(id: number): void;
    ariaLabel: string;
  }) => (
    <select
      aria-label={ariaLabel}
      value={chainId}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      <option value={1}>Ethereum</option>
      <option value={8453}>Base</option>
    </select>
  ),
}));
vi.mock("@/utils", () => ({ getPath: (tool: string) => `/${tool}/` }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("./StorageContractLabels", () => ({
  StorageContractLabels: () => null,
}));
vi.mock("./useTransactionDecoding", () => ({
  useTransactionDecoding: (
    _doc: unknown,
    _journal: unknown,
    _page: number,
    getWitness: (signal: AbortSignal) => Promise<unknown>
  ) => {
    mocks.getWitness = getWitness;
    return mocks.rows;
  },
  changeKey: (change: { address: string; slot: string }) =>
    `${change.address}:${change.slot}`,
  pendingDecoding: { loading: true },
}));
import { StorageTransaction } from "./StorageTransaction";
const address = `0x${"11".repeat(20)}` as const;
const hash = slotHex(1n);
function document(
  chainId = 1,
  transactionHash = hash,
  block = 10n
): StorageTransactionDocument {
  return {
    version: 1,
    source: "geth-prestate-diff",
    chainId,
    transactionHash,
    block: {
      number: String(block),
      hash: slotHex(block),
      parentHash: slotHex(block - 1n),
    },
    transactionIndex: "0",
    status: "success",
    changes: [
      {
        address,
        slot: slotHex(0n),
        before: slotHex(0n),
        after: slotHex(block),
      },
    ],
    accounts: [],
    completeness: "provider-diff",
    warnings: [],
  };
}
beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  window.history.replaceState(null, "", "/storage?rpc=secret#private");
  mocks.saved = { ready: true, revision: 0 };
  mocks.prestate.mockReset();
  mocks.rows = {};
  mocks.fetch.mockReset();
  mocks.fetch.mockImplementation(async (chainId, hash) =>
    document(chainId, hash)
  );
});
afterEach(cleanup);
it("normalizes an explorer URL, selects its network and loads once without share controls", async () => {
  const resolved = vi.fn();
  const hook = render(
    <ChakraProvider>
      <StorageTransaction standalone chainId={1} onResolved={resolved} />
    </ChakraProvider>
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Transaction hash or explorer URL" }),
    { target: { value: `https://basescan.org/tx/${hash}` } }
  );
  expect(
    (
      screen.getByRole("combobox", {
        name: "Transaction network",
      }) as HTMLSelectElement
    ).value
  ).toBe("8453");
  expect(
    (
      screen.getByRole("textbox", {
        name: "Transaction hash or explorer URL",
      }) as HTMLInputElement
    ).value
  ).toBe(hash);
  fireEvent.click(screen.getByRole("button", { name: "Load storage changes" }));
  await waitFor(() => expect(screen.getByText(/1 changed slots/)).toBeTruthy());
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(mocks.fetch.mock.calls[0].slice(0, 2)).toEqual([8453, hash]);
  expect(resolved).toHaveBeenCalledWith({ chainId: 8453, hash });
  expect(
    screen.queryByRole("button", { name: "Create share link" })
  ).toBeNull();
  mocks.saved = { ...mocks.saved, revision: 1 };
  hook.rerender(
    <ChakraProvider>
      <StorageTransaction standalone chainId={1} onResolved={resolved} />
    </ChakraProvider>
  );
  expect(screen.queryByText(/1 changed slots/)).toBeNull();
  expect(
    (
      screen.getByRole("textbox", {
        name: "Transaction hash or explorer URL",
      }) as HTMLInputElement
    ).value
  ).toBe(hash);
  expect(
    (
      screen.getByRole("combobox", {
        name: "Transaction network",
      }) as HTMLSelectElement
    ).value
  ).toBe("8453");
});
it("waits for saved RPC settings before auto-loading a transaction query", async () => {
  mocks.saved.ready = false;
  const hook = render(
    <ChakraProvider>
      <StorageTransaction
        standalone
        chainId={8453}
        transactionHash={hash}
        autoLoad
      />
    </ChakraProvider>
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
  mocks.saved = { ready: true, revision: 0 };
  hook.rerender(
    <ChakraProvider>
      <StorageTransaction
        standalone
        chainId={8453}
        transactionHash={hash}
        autoLoad
      />
    </ChakraProvider>
  );
  await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(1));
  expect(mocks.fetch.mock.calls[0].slice(0, 2)).toEqual([8453, hash]);
});
it("cancels an old transaction when its input changes and ignores a late result", async () => {
  let release!: (value: StorageTransactionDocument) => void;
  mocks.fetch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );
  render(
    <ChakraProvider>
      <StorageTransaction standalone chainId={1} />
    </ChakraProvider>
  );
  const input = screen.getByRole("textbox", {
    name: "Transaction hash or explorer URL",
  });
  fireEvent.change(input, { target: { value: hash } });
  fireEvent.click(screen.getByRole("button", { name: "Load storage changes" }));
  expect(
    screen.getByRole("status", { name: "Loading storage changes" })
  ).toBeTruthy();
  const signal = mocks.fetch.mock.calls[0][2] as AbortSignal;
  fireEvent.change(input, { target: { value: slotHex(2n) } });
  expect(signal.aborted).toBe(true);
  expect(
    screen.queryByRole("status", { name: "Loading storage changes" })
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Load storage changes" }));
  await waitFor(() => expect(screen.getByText(/1 changed slots/)).toBeTruthy());
  await act(async () => {
    release(document(1, hash, 99n));
  });
  expect(screen.queryByText(slotHex(99n))).toBeNull();
  expect(mocks.fetch.mock.lastCall?.[1]).toBe(slotHex(2n));
});
it("keeps embedded tracer results opt-in without adding a second network selector", async () => {
  render(
    <ChakraProvider>
      <StorageTransaction chainId={1} transactionHash={hash} />
    </ChakraProvider>
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("combobox", { name: "Transaction network" })
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Load storage changes" }));
  await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(1));
});

it("groups changes by contract and toggles each slot inline", async () => {
  const evidence = document();
  evidence.changes.push({
    ...evidence.changes[0],
    slot: slotHex(1n),
    before: slotHex(5n),
    after: slotHex(6n),
  });
  mocks.fetch.mockResolvedValueOnce(evidence);
  render(
    <ChakraProvider>
      <StorageTransaction chainId={1} transactionHash={hash} autoLoad />
    </ChakraProvider>
  );
  await waitFor(() => expect(screen.getByText("2 changed slots")).toBeTruthy());
  expect(screen.getAllByText("Contract")).toHaveLength(1);
  const slot = screen.getByRole("button", {
    name: `Storage details for slot ${address}:${slotHex(0n)}`,
  });
  fireEvent.click(slot);
  expect(slot.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(slot);
  expect(slot.getAttribute("aria-expanded")).toBe("false");
  expect(screen.getByText("Advanced settings")).toBeTruthy();
});

it("loads a pasted explorer URL immediately using its network", async () => {
  render(
    <ChakraProvider>
      <StorageTransaction standalone chainId={1} />
    </ChakraProvider>
  );
  const input = screen.getByRole("textbox", {
    name: "Transaction hash or explorer URL",
  });
  fireEvent.paste(input, {
    clipboardData: { getData: () => `https://basescan.org/tx/${hash}` },
  });
  await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(1));
  expect(mocks.fetch.mock.calls[0].slice(0, 2)).toEqual([8453, hash]);
  await waitFor(() => expect(screen.getByText("1 changed slots")).toBeTruthy());
});

it("does not auto-load a pasted plain transaction hash", () => {
  render(
    <ChakraProvider>
      <StorageTransaction standalone chainId={1} />
    </ChakraProvider>
  );
  fireEvent.paste(
    screen.getByRole("textbox", { name: "Transaction hash or explorer URL" }),
    { clipboardData: { getData: () => hash } }
  );
  expect(mocks.fetch).not.toHaveBeenCalled();
});

it("shows raw values first, then replaces the heading with the resolved name without a click", async () => {
  const view = render(
    <ChakraProvider>
      <StorageTransaction
        standalone
        chainId={1}
        transactionHash={hash}
        autoLoad
      />
    </ChakraProvider>
  );
  const label = `Storage details for slot ${address}:${slotHex(0n)}`;
  await waitFor(() =>
    expect(screen.getByRole("button", { name: label })).toBeTruthy()
  );
  expect(screen.getByRole("button", { name: label }).textContent).toContain(
    "Slot 0"
  );
  const decoding = screen.getByRole("status", { name: "Decoding slot" });
  fireEvent.pointerEnter(decoding);
  expect(await screen.findByRole("tooltip")).toHaveProperty(
    "textContent",
    "Decoding…"
  );
  fireEvent.pointerLeave(decoding);
  expect(screen.getByText("Before")).toBeTruthy();
  expect(screen.getByText("After")).toBeTruthy();
  mocks.rows = {
    [`${address}:${slotHex(0n)}`]: {
      loading: false,
      before: { fields: [{ label: "balances[alice]" }] },
    },
  };
  view.rerender(
    <ChakraProvider>
      <StorageTransaction
        standalone
        chainId={1}
        transactionHash={hash}
        autoLoad
      />
    </ChakraProvider>
  );
  expect(screen.queryByRole("button", { name: label })).toBeNull();
  expect(screen.getByText("balances[alice]")).toBeTruthy();
  expect(screen.getByText("Slot 0")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Decoding slot" })).toBeNull();
});

it("shares one prestate request between background slots, including a failed request", async () => {
  render(
    <ChakraProvider>
      <StorageTransaction
        standalone
        chainId={1}
        transactionHash={hash}
        autoLoad
      />
    </ChakraProvider>
  );
  await waitFor(() => expect(screen.getByText(/1 changed slots/)).toBeTruthy());
  const signal = new AbortController().signal;
  mocks.prestate.mockRejectedValue(new Error("No prestate"));
  const results = await Promise.allSettled([
    mocks.getWitness!(signal),
    mocks.getWitness!(signal),
  ]);
  expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  await expect(mocks.getWitness!(signal)).rejects.toThrow("No prestate");
  expect(mocks.prestate).toHaveBeenCalledTimes(1);
});
