// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import { StorageTransactionDecoded } from "./StorageTransactionDecoded";
import { slotHex } from "@/lib/storage/model";
import type { StorageTransactionDocument } from "@/lib/storage/transaction";
const mocks = vi.hoisted(() => ({ layout: vi.fn(), namespaces: vi.fn() }));
vi.mock("@/lib/storage/layout", () => ({
  resolveStorageLayout: mocks.layout,
  discoverStorageNamespaces: mocks.namespaces,
}));
vi.mock("@/components/decodedParams/ParamValue", () => ({
  ParamValue: ({ arg }: { arg: { value: string } }) => <span>{arg.value}</span>,
}));
afterEach(() => {
  cleanup();
  mocks.layout.mockReset();
  mocks.namespaces.mockReset();
});
const address = `0x${"11".repeat(20)}` as const;
const document: StorageTransactionDocument = {
  version: 1,
  source: "geth-prestate-diff",
  chainId: 1337,
  transactionHash: slotHex(1n),
  block: { number: "2", hash: slotHex(2n), parentHash: slotHex(3n) },
  transactionIndex: "0",
  status: "success",
  changes: [
    { address, slot: slotHex(0n), before: slotHex(2n), after: slotHex(4n) },
    { address, slot: slotHex(1n), before: slotHex(8n), after: slotHex(9n) },
  ],
  accounts: [
    {
      address,
      beforeCode: "0x6000",
      afterCode: "0x6001",
      lifecycle: "existing",
    },
  ],
  completeness: "provider-diff",
  warnings: [],
};
const layout = {
  storage: [{ label: "counter", slot: "0", offset: 0, type: "u" }],
  types: { u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" } },
};
const getWitness = vi.fn();
it("renders before and after with their independently associated layout labels", async () => {
  mocks.layout.mockImplementation(async ({ runtime }) => ({
    version: 1,
    chainId: 1337,
    address,
    runtimeBytecode: runtime,
    scopes: [
      {
        id: "root",
        root: "0",
        label: "Root",
        provenance: "sourcify",
        layout: {
          ...layout,
          storage: [
            {
              ...layout.storage[0],
              label: runtime === "0x6000" ? "oldCounter" : "newCounter",
            },
          ],
        },
      },
    ],
  }));
  render(
    <ChakraProvider>
      <StorageTransactionDecoded
        document={document}
        change={document.changes[0]}
        getWitness={getWitness}
      />
    </ChakraProvider>
  );
  expect(
    screen.queryByRole("button", { name: "Decode selected change" })
  ).toBeNull();
  await waitFor(() => expect(screen.getByText("oldCounter")).toBeTruthy());
  expect(screen.getByText("newCounter")).toBeTruthy();
  expect(screen.getByText("2")).toBeTruthy();
  expect(screen.getByText("4")).toBeTruthy();
});
it("applies a manual layout to only the explicitly chosen boundary side", async () => {
  render(
    <ChakraProvider>
      <StorageTransactionDecoded
        document={document}
        change={document.changes[0]}
        getWitness={getWitness}
      />
    </ChakraProvider>
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("status", { name: "Loading storage changes" })
    ).toBeNull()
  );
  const initialCalls = mocks.layout.mock.calls.length;
  fireEvent.change(
    screen.getByRole("textbox", { name: "Transaction layout JSON" }),
    { target: { value: JSON.stringify(layout) } }
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Apply manual boundary layout" })
  );
  await waitFor(() => expect(screen.getByText("counter")).toBeTruthy());
  const after = screen.getByRole("heading", {
    name: "After transaction",
  }).parentElement!;
  expect(within(after).queryByText("counter")).toBeNull();
  expect(mocks.layout).toHaveBeenCalledTimes(initialCalls);
});
it("cannot publish a delayed decode into a newly selected slot", async () => {
  let release!: (artifact: unknown) => void;
  const promise = new Promise((resolve) => {
    release = resolve;
  });
  mocks.layout.mockReturnValue(promise);
  const view = render(
    <ChakraProvider>
      <StorageTransactionDecoded
        key="first"
        document={document}
        change={document.changes[0]}
        getWitness={getWitness}
      />
    </ChakraProvider>
  );
  expect(
    screen.queryByRole("button", { name: "Decode selected change" })
  ).toBeNull();
  view.rerender(
    <ChakraProvider>
      <StorageTransactionDecoded
        key="second"
        document={document}
        change={document.changes[1]}
        getWitness={getWitness}
      />
    </ChakraProvider>
  );
  await act(async () =>
    release({
      version: 1,
      chainId: 1337,
      address,
      runtimeBytecode: "0x6000",
      scopes: [{ id: "root", root: "0", layout, provenance: "sourcify" }],
    })
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("status", { name: "Loading storage changes" })
    ).toBeNull()
  );
  expect(screen.queryByText("counter")).toBeNull();
});
