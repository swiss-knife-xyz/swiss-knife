// @vitest-environment jsdom
import { render, screen, waitFor, cleanup, act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  saved: { ready: true, revision: 0 },
}));
vi.mock("@/lib/addressDisplayLabels", () => ({
  resolveAddressDisplayLabels: mocks.resolve,
}));
vi.mock("@/lib/customChains/store", () => ({
  useCustomChains: () => mocks.saved,
}));
import { StorageContractLabels } from "./StorageContractLabels";
afterEach(() => {
  cleanup();
  mocks.resolve.mockReset();
  mocks.saved = { ready: true, revision: 0 };
});
it("uses shared address-return labels for the contract network", async () => {
  mocks.resolve.mockResolvedValue(["USDC"]);
  render(
    <ChakraProvider>
      <StorageContractLabels address="0xabc" chainId={1} />
    </ChakraProvider>
  );
  await screen.findByText("USDC");
  expect(mocks.resolve.mock.calls[0].slice(0, 2)).toEqual(["0xabc", 1]);
});
it("waits for saved settings and drops labels when the network changes", async () => {
  mocks.saved.ready = false;
  mocks.resolve.mockResolvedValue(["USDC"]);
  const view = render(
    <ChakraProvider>
      <StorageContractLabels address="0xabc" chainId={1} />
    </ChakraProvider>
  );
  expect(mocks.resolve).not.toHaveBeenCalled();
  mocks.saved.ready = true;
  view.rerender(
    <ChakraProvider>
      <StorageContractLabels address="0xabc" chainId={1} />
    </ChakraProvider>
  );
  await screen.findByText("USDC");
  mocks.resolve.mockReturnValue(new Promise(() => {}));
  view.rerender(
    <ChakraProvider>
      <StorageContractLabels address="0xabc" chainId={8453} />
    </ChakraProvider>
  );
  expect(screen.queryByText("USDC")).toBeNull();
  await waitFor(() => expect(mocks.resolve).toHaveBeenCalledTimes(2));
});
it("ignores a late response for a previous contract", async () => {
  let resolve!: (labels: string[]) => void;
  mocks.resolve
    .mockReturnValueOnce(
      new Promise<string[]>((done) => {
        resolve = done;
      })
    )
    .mockResolvedValue(["UNI"]);
  const view = render(
    <ChakraProvider>
      <StorageContractLabels address="0xabc" chainId={1} />
    </ChakraProvider>
  );
  view.rerender(
    <ChakraProvider>
      <StorageContractLabels address="0xdef" chainId={1} />
    </ChakraProvider>
  );
  await screen.findByText("UNI");
  await act(async () => resolve(["USDC"]));
  expect(screen.queryByText("USDC")).toBeNull();
});
