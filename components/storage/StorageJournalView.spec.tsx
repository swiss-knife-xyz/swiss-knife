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
import { StorageJournalView } from "./StorageJournalView";
import type { StorageJournal } from "@/lib/storage/journal";
import { slotHex } from "@/lib/storage/model";
const mocks = vi.hoisted(() => ({ layout: vi.fn() }));
vi.mock("@/lib/storage/layout", () => ({
  resolveStorageLayout: mocks.layout,
  discoverStorageNamespaces: vi.fn(),
}));
vi.mock("@/components/decodedParams/ParamValue", () => ({
  ParamValue: ({ arg }: { arg: { value: string } }) => <span>{arg.value}</span>,
}));
afterEach(() => {
  cleanup();
  mocks.layout.mockReset();
});
const address = `0x${"11".repeat(20)}` as const;
function journal(): StorageJournal {
  return {
    version: 1,
    transactionHash: slotHex(1n),
    blockHash: slotHex(2n),
    completeness: "complete",
    steps: 100,
    notes: [],
    hashes: [],
    frames: [
      {
        id: 0,
        parent: null,
        type: "CALL",
        code: address,
        storage: address,
        runtime: "0x6000",
        error: false,
        rolledBack: false,
      },
    ],
    writes: [
      {
        order: 1,
        frame: 0,
        pc: 1,
        space: "persistent",
        address,
        slot: slotHex(0n),
        before: slotHex(5n),
        after: slotHex(9n),
        outcome: "retained",
      },
      {
        order: 2,
        frame: 0,
        pc: 2,
        space: "transient",
        address,
        slot: slotHex(1n),
        after: slotHex(3n),
        outcome: "retained",
      },
    ],
  };
}
const layout = {
  storage: [{ label: "counter", slot: "0", offset: 0, type: "u" }],
  types: { u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" } },
};
it("decodes explicit manual write interpretations while preserving raw attempted values", async () => {
  render(
    <ChakraProvider>
      <StorageJournalView chainId={1} journal={journal()} />
    </ChakraProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Inspect write 1" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Write layout JSON" }), {
    target: { value: JSON.stringify(layout) },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Apply user-supplied layout" })
  );
  await waitFor(() => expect(screen.getByText("counter")).toBeTruthy());
  expect(screen.getByText("5")).toBeTruthy();
  expect(screen.getByText("9")).toBeTruthy();
  expect(screen.getByText(/Manual · manual/)).toBeTruthy();
});
it("does not use persistent compiler layouts for transient operations", async () => {
  render(
    <ChakraProvider>
      <StorageJournalView chainId={1} journal={journal()} />
    </ChakraProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Inspect write 2" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Interpret using executed code" })
  );
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(
      "Transient slot. Import a layout"
    )
  );
  expect(mocks.layout).not.toHaveBeenCalled();
});
it("discards delayed interpretations after another write is selected", async () => {
  let release!: (artifact: unknown) => void;
  mocks.layout.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );
  render(
    <ChakraProvider>
      <StorageJournalView chainId={1} journal={journal()} />
    </ChakraProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Inspect write 1" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Interpret using executed code" })
  );
  fireEvent.click(screen.getByRole("button", { name: "Inspect write 2" }));
  await act(async () =>
    release({
      scopes: [
        {
          id: "root",
          label: "Root",
          root: "0",
          provenance: "sourcify",
          layout,
        },
      ],
    })
  );
  expect(screen.queryByText("counter")).toBeNull();
  expect(
    screen.getByRole("heading", { name: "Write 2 · retained · transient" })
  ).toBeTruthy();
});
