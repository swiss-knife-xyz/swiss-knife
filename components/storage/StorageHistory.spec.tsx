// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import { StorageHistory } from "./StorageHistory";
import { slotHex } from "@/lib/storage/model";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/storage/historyBrowser", () => ({
  fetchStorageHistory: mocks.fetch,
  verifyIndexedHistory: mocks.verify,
}));
afterEach(() => {
  cleanup();
  mocks.fetch.mockReset();
  mocks.verify.mockReset();
});
const address = `0x${"11".repeat(20)}`;
const props = {
  chainId: 1337,
  address,
  slot: 0n,
  label: "counter",
  onSlot: vi.fn(),
  onPath: vi.fn(async () => {}),
};
const coverage = {
  version: 1,
  sourceLabel: "Local",
  chainId: 1337,
  address,
  ranges: [{ from: "1", to: "2", endHash: slotHex(2n) }],
  blocks: "2",
  detailedBlocks: "2",
  confirmations: "0",
  lastCheckedAt: null,
  rangesTruncated: false,
};
it("renders raw slot history with explicit coverage only after RPC verification", async () => {
  mocks.fetch.mockResolvedValue({
    coverage,
    items: [
      {
        transactionHash: slotHex(10n),
        block: { number: "2", hash: slotHex(2n) },
        transactionIndex: "0",
        before: slotHex(7n),
        after: slotHex(9n),
        details: "complete",
      },
    ],
  });
  render(
    <ChakraProvider>
      <StorageHistory {...props} />
    </ChakraProvider>
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Load selected slot history" })
  );
  await waitFor(() => expect(screen.getByText(/Source: Local/)).toBeTruthy());
  expect(mocks.verify).toHaveBeenCalled();
  expect(screen.getByText(slotHex(9n))).toBeTruthy();
  expect(screen.getByText("1–2")).toBeTruthy();
});
it("keeps unknown key preimages visible and preserves their explicit unresolved state", async () => {
  mocks.fetch.mockResolvedValue({
    coverage,
    items: [
      {
        transactionHash: slotHex(10n),
        block: { number: "2", hash: slotHex(2n) },
        order: 5,
        frame: 0,
        hash: slotHex(8n),
        input: "0x1234",
        rolledBack: false,
        interpretations: [],
      },
    ],
  });
  render(
    <ChakraProvider>
      <StorageHistory {...props} />
    </ChakraProvider>
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Browse discovered keys" })
  );
  await waitFor(() => expect(screen.getByText(/Unknown key/)).toBeTruthy());
  fireEvent.click(
    screen.getByRole("button", { name: "Inspect physical slot" })
  );
  expect(props.onSlot).toHaveBeenCalledWith(slotHex(8n));
});
it("does not turn unavailable index or branch mismatch errors into zero-history claims", async () => {
  mocks.fetch.mockRejectedValue(new Error("No index configured"));
  render(
    <ChakraProvider>
      <StorageHistory {...props} />
    </ChakraProvider>
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Load selected slot history" })
  );
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(
      "No index configured"
    )
  );
  expect(screen.queryByText(/No committed changes/)).toBeNull();
});
it("discards a delayed history response when the selected slot changes", async () => {
  let release!: (value: unknown) => void;
  mocks.fetch.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );
  const view = render(
    <ChakraProvider>
      <StorageHistory {...props} />
    </ChakraProvider>
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Load selected slot history" })
  );
  view.rerender(
    <ChakraProvider>
      <StorageHistory {...props} slot={1n} />
    </ChakraProvider>
  );
  await act(async () => release({ coverage, items: [] }));
  expect(screen.queryByText(/Source: Local/)).toBeNull();
});

it("verifies every cursor page and returns to the prior slot-history page", async () => {
  const item = (number: number) => ({
    transactionHash: slotHex(BigInt(number + 10)),
    block: { number: String(number), hash: slotHex(BigInt(number)) },
    transactionIndex: "0",
    before: slotHex(0n),
    after: slotHex(BigInt(number)),
    details: "complete",
  });
  mocks.fetch.mockImplementation(async (query) =>
    query.cursor === "next-page"
      ? { coverage, items: [item(1)] }
      : { coverage, items: [item(2)], nextCursor: "next-page" }
  );
  render(
    <ChakraProvider>
      <StorageHistory {...props} />
    </ChakraProvider>
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Load selected slot history" })
  );
  await waitFor(() => expect(screen.getByText("Page 1")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Next history page" }));
  await waitFor(() => expect(screen.getByText("Page 2")).toBeTruthy());
  expect(mocks.fetch.mock.lastCall?.[0]).toMatchObject({
    kind: "changes",
    cursor: "next-page",
    slot: slotHex(0n),
  });
  expect(mocks.verify).toHaveBeenCalledTimes(2);
  fireEvent.click(
    screen.getByRole("button", { name: "Previous history page" })
  );
  await waitFor(() => expect(screen.getByText("Page 1")).toBeTruthy());
  expect(mocks.fetch.mock.lastCall?.[0].cursor).toBeUndefined();
  expect(mocks.verify).toHaveBeenCalledTimes(3);
});
