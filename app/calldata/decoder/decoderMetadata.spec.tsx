import { decoderRevertSample } from "./samples";
import React from "react";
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
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { CalldataDecoderPage } from "./CalldataDecoderPage";
import { Interface } from "ethers";
import { AddressParam } from "@/components/decodedParams/AddressParam";

const mocks = vi.hoisted(() => ({
  decode: vi.fn(),
  getClient: vi.fn(),
  abi: vi.fn(),
  labels: vi.fn(),
  resolve: vi.fn(),
  avatar: vi.fn(),
  url: vi.fn(),
  clearMount: vi.fn(),
  query: "",
}));
vi.mock("@/components/ClearSigning/ClearSigningSummary", () => ({
  default: function ClearSigningTestSummary() {
    React.useEffect(() => { mocks.clearMount(); }, []);
    return <section aria-label="Clear signing test" data-testid="clear-summary">Readable summary</section>;
  },
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mocks.query),
}));
vi.mock("@/lib/decoder", () => ({
  decodeRecursive: mocks.decode,
  decodeEvents: vi.fn(),
}));
vi.mock("@/lib/publicClient", () => ({ getPublicClient: mocks.getClient }));
vi.mock("@/utils", () => ({
  startHexWith0x: (s: string) => (s.startsWith("0x") ? s : `0x${s}`),
  resolveERC3770Address: (s: string) => ({ address: s }),
  fetchContractAbi: mocks.abi,
  resolveAddressToName: mocks.resolve,
  getNameAvatar: mocks.avatar,
  getPath: () => "/",
}));
vi.mock("@/utils/addressLabels", () => ({ fetchAddressLabels: mocks.labels }));
vi.mock("@/hooks/useAddressBook", () => ({
  useAddressBook: () => ({ isReady: true, getLabel: () => null }),
}));
vi.mock("@/components/AddressBook", () => ({ AddressLabelModal: () => null }));
vi.mock("@monaco-editor/react", () => ({ Editor: () => null }));
vi.mock("@/components/InputField", () => ({
  InputField: (p: any) => <input {...p} />,
}));
vi.mock("@/components/CopyToClipboard", () => ({
  CopyToClipboard: ({ textToCopy, labelText }: any) => (
    <button data-copy={textToCopy}>{labelText ?? "Copy"}</button>
  ),
}));
vi.mock("@/components/decodedParams", async () => ({
  AddressParam: (await import("@/components/decodedParams/AddressParam"))
    .AddressParam,
  UintParam: () => null,
  IntParam: () => null,
  StringParam: () => null,
}));
vi.mock("@/components/decodedParams/TreeBytesParam", () => ({
  TreeBytesParam: () => null,
}));
vi.mock("@/components/DarkSelect", () => ({
  DarkSelect: ({
    ariaLabel,
    selectedOption,
    setSelectedOption,
    options,
  }: any) => (
    <select
      aria-label={ariaLabel ?? "Network"}
      value={selectedOption?.value ?? ""}
      onChange={(e) =>
        setSelectedOption(
          options.flatMap((entry: any) => entry.options ?? [entry]).find((o: any) => String(o.value) === e.target.value) ?? null
        )
      }
    >
      <option value="">Select network</option>
      {options.flatMap((entry: any) => entry.options ?? [entry]).map((o: any) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));

const address = "0x0000000000000000000000000000000000000001";
const arg = {
  name: "token",
  baseType: "address",
  type: "address",
  value: address,
};
function page(query = "") {
  mocks.query = query;
  return (
    <ChakraProvider>
      <NuqsTestingAdapter
        searchParams={query}
        hasMemory
        onUrlUpdate={mocks.url}
      >
        <CalldataDecoderPage />
      </NuqsTestingAdapter>
    </ChakraProvider>
  );
}
function param(chainId?: number, a = address) {
  return (
    <ChakraProvider>
      <AddressParam address={a} chainId={chainId} showLink />
    </ChakraProvider>
  );
}
async function decode() {
  fireEvent.change(screen.getByRole("textbox", { name: "Calldata" }), {
    target: { value: "0x12345678" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Decode" }));
  await screen.findByText("Decoded calldata");
}
const lookupName = "Network lookup";
const gearName = "Decoder settings";
// The optional metadata network is only reachable through the gear panel.
async function openLookup() {
  if (!screen.queryByRole("combobox", { name: lookupName })) {
    fireEvent.click(screen.getByRole("button", { name: gearName }));
  }
  return (await screen.findByRole("combobox", {
    name: lookupName,
  })) as HTMLSelectElement;
}
async function selectChain(value: string) {
  fireEvent.change(await openLookup(), { target: { value } });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.query = "";
  window.history.replaceState(null, "", "/");
  mocks.decode.mockResolvedValue({
    args: [arg],
    rawArgs: [address],
    functionName: "transfer",
    signature: "transfer(address)",
  });
  mocks.getClient.mockImplementation((chain: number) => ({
    getBytecode: vi.fn().mockResolvedValue("0x01"),
    readContract: vi
      .fn()
      .mockResolvedValue(chain === 1 ? "ETH-TOKEN" : "BASE-TOKEN"),
  }));
  mocks.abi.mockResolvedValue(null);
  mocks.labels.mockResolvedValue([]);
  mocks.resolve.mockResolvedValue(null);
  mocks.avatar.mockResolvedValue(null);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("decodes manually without a network and keeps the raw address without chain RPCs", async () => {
  render(page());
  await decode();
  expect(screen.getByDisplayValue(address)).toBeTruthy();
  expect(mocks.getClient).not.toHaveBeenCalled();
  expect(mocks.decode).toHaveBeenCalledWith(
    expect.objectContaining({ address: undefined, abi: undefined })
  );
  expect((await openLookup()).value).toBe("0");
});

it("keeps calldata as the only inline field and hides network lookup behind an accessible gear", async () => {
  render(page());
  expect(screen.queryByRole("combobox", { name: lookupName })).toBeNull();
  expect(screen.queryByText(/Optionally select a network/)).toBeNull();
  const gear = screen.getByRole("button", { name: gearName });
  expect(gear.getAttribute("aria-expanded")).toBe("false");

  fireEvent.click(gear);
  expect(gear.getAttribute("aria-expanded")).toBe("true");
  const dialog = await screen.findByRole("dialog", { name: gearName });
  expect(gear.getAttribute("aria-controls")).toBe(dialog.id);
  const select = (await screen.findByRole("combobox", {
    name: lookupName,
  })) as HTMLSelectElement;
  // Opening moves focus into the panel.
  await waitFor(() => expect(document.activeElement).toBe(select));
  expect(select.value).toBe("0");
  expect(select.selectedOptions[0].textContent).toBe("None");

  fireEvent.change(select, { target: { value: "8453" } });
  fireEvent.keyDown(select, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("combobox", { name: lookupName })).toBeNull()
  );
  expect(screen.queryByRole("dialog", { name: gearName })).toBeNull();
  expect(gear.getAttribute("aria-expanded")).toBe("false");
  await waitFor(() => expect(document.activeElement).toBe(gear));

  // The selection survives close/reopen and still drives decoding metadata + URL.
  expect((await openLookup()).value).toBe("8453");
  await decode();
  await screen.findByText("BASE-TOKEN");
  expect(mocks.decode).toHaveBeenCalledWith(
    expect.objectContaining({ chainId: undefined, address: undefined })
  );
  await waitFor(() =>
    expect(mocks.url.mock.lastCall![0].searchParams.get("chainId")).toBe(
      "8453"
    )
  );
});

it("closes the network panel with Escape on the gear and returns focus to it", async () => {
  render(page());
  const gear = screen.getByRole("button", { name: gearName });
  gear.focus();
  fireEvent.click(gear);
  const select = await screen.findByRole("combobox", { name: lookupName });
  await waitFor(() => expect(document.activeElement).toBe(select));
  gear.focus();
  fireEvent.keyDown(gear, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: gearName })).toBeNull();
  expect(gear.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(gear);
  // Clicking the gear again toggles it closed as well.
  fireEvent.click(gear);
  await screen.findByRole("dialog", { name: gearName });
  fireEvent.click(gear);
  expect(screen.queryByRole("dialog", { name: gearName })).toBeNull();
});

it("lets an open nested select list consume Escape before the panel closes", async () => {
  render(page());
  const select = await openLookup();
  // react-select marks its input aria-expanded while its list is open.
  select.setAttribute("aria-expanded", "true");
  fireEvent.keyDown(select, { key: "Escape" });
  expect(screen.getByRole("dialog", { name: gearName })).toBeTruthy();
  select.setAttribute("aria-expanded", "false");
  fireEvent.keyDown(select, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: gearName })).toBeNull();
});

it("dismisses the network panel on an outside press or when focus leaves it", async () => {
  render(page());
  await openLookup();
  fireEvent.mouseDown(screen.getByRole("dialog", { name: gearName }));
  expect(screen.getByRole("dialog", { name: gearName })).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole("button", { name: "Decode" }));
  expect(screen.queryByRole("dialog", { name: gearName })).toBeNull();

  const select = await openLookup();
  // React's onBlur listens to the bubbling focusout event.
  fireEvent.focusOut(select, {
    relatedTarget: screen.getByRole("button", { name: "Decode" }),
  });
  expect(screen.queryByRole("dialog", { name: gearName })).toBeNull();
});

it("keeps the required Chain selector inline for the address mode", () => {
  render(page());
  fireEvent.click(screen.getByText("from Address"));
  expect(screen.getByRole("button", { name: gearName })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Network" })).toBeTruthy();
});

it("refreshes metadata on chain changes without decoding again or replacing the address", async () => {
  render(page());
  await selectChain("1");
  await decode();
  await screen.findByText("ETH-TOKEN");
  await selectChain("8453");
  await screen.findByText("BASE-TOKEN");
  expect(screen.queryByText("ETH-TOKEN")).toBeNull();
  expect(screen.getByDisplayValue(address)).toBeTruthy();
  expect(mocks.decode).toHaveBeenCalledTimes(1);
  await selectChain("0");
  await waitFor(() => expect(screen.queryByText("BASE-TOKEN")).toBeNull());
  expect(screen.getByDisplayValue(address)).toBeTruthy();
});

it("ignores an old chain's slow symbol response", async () => {
  const slow = deferred<string>();
  mocks.getClient.mockImplementation((chain: number) => ({
    getBytecode: vi.fn().mockResolvedValue("0x01"),
    readContract: vi
      .fn()
      .mockReturnValue(
        chain === 1 ? slow.promise : Promise.resolve("BASE-TOKEN")
      ),
  }));
  const view = render(param(1));
  await waitFor(() => expect(mocks.getClient).toHaveBeenCalledWith(1));
  view.rerender(param(8453));
  await screen.findByText("BASE-TOKEN");
  await act(async () => {
    slow.resolve("STALE-ETH");
    await slow.promise;
  });
  expect(screen.queryByText("STALE-ETH")).toBeNull();
  expect(screen.getByText("BASE-TOKEN")).toBeTruthy();
});

it.each(["1", "8453"])(
  "honors an explicit no-ABI metadata network in a deep link: %s",
  async (chain) => {
    render(page(`?calldata=0x12345678&chainId=${chain}`));
    await screen.findByText(chain === "1" ? "ETH-TOKEN" : "BASE-TOKEN");
    expect((await openLookup()).value).toBe(chain);
    expect(mocks.getClient).toHaveBeenCalledWith(Number(chain));
    expect(mocks.getClient).not.toHaveBeenCalledWith(chain === "1" ? 8453 : 1);
    expect(mocks.decode).toHaveBeenCalledTimes(1);
  }
);

it("keeps the selected network when editing or pasting calldata and serializes Ethereum explicitly", async () => {
  render(page());
  await selectChain("1");
  await decode();
  await screen.findByText("ETH-TOKEN");
  await waitFor(() =>
    expect(mocks.url).toHaveBeenLastCalledWith(
      expect.objectContaining({
        searchParams: expect.any(URLSearchParams),
      })
    )
  );
  expect(mocks.url.mock.lastCall![0].searchParams.get("chainId")).toBe("1");
  fireEvent.paste(screen.getByRole("textbox", { name: "Calldata" }), {
    clipboardData: { getData: () => "0xabcdef01" },
  });
  await waitFor(() => expect(mocks.decode).toHaveBeenCalledTimes(2));
  expect(screen.getByText("ETH-TOKEN")).toBeTruthy();
  await waitFor(() =>
    expect(mocks.url.mock.lastCall![0].searchParams.get("calldata")).toBe(
      "0xabcdef01"
    )
  );
  expect(mocks.url.mock.lastCall![0].searchParams.get("chainId")).toBe("1");
  await selectChain("0");
  await waitFor(() =>
    expect(mocks.url.mock.lastCall![0].searchParams.has("chainId")).toBe(false)
  );
});

it("treats an unsupported URL chain as no network while retaining manual decoding", async () => {
  render(page("?calldata=0x12345678&chainId=9007199254740991"));
  await screen.findByText("Decoded calldata");
  expect(screen.getByDisplayValue(address)).toBeTruthy();
  expect(mocks.getClient).not.toHaveBeenCalled();
  expect((await openLookup()).value).toBe("0");
});

it("passes the metadata chain to addresses nested in arrays, tuples and decoded bytes", async () => {
  const args = [
    {
      ...arg,
      name: "tokens",
      type: "address[]",
      baseType: "array",
      value: [arg],
    },
    { ...arg, name: "pair", type: "tuple", baseType: "tuple", value: [arg] },
    {
      ...arg,
      name: "data",
      type: "bytes",
      baseType: "bytes",
      value: { decoded: { args: [arg], functionName: "inner" } },
    },
  ];
  mocks.decode.mockResolvedValue({ args, rawArgs: [], functionName: "batch" });
  render(page());
  await selectChain("8453");
  await decode();
  await waitFor(() =>
    expect(screen.getAllByText("BASE-TOKEN")).toHaveLength(3)
  );
  expect(screen.getAllByDisplayValue(address)).toHaveLength(3);
});

it("falls back to a verified contract name when the token symbol is unavailable", async () => {
  mocks.getClient.mockReturnValue({
    getBytecode: vi.fn().mockResolvedValue("0x01"),
    readContract: vi.fn().mockRejectedValue(new Error("No symbol")),
  });
  mocks.abi.mockResolvedValue({ name: "Verified Contract", abi: [] });
  render(param(8453));
  await screen.findByText("Verified Contract");
  expect(mocks.abi).toHaveBeenCalledWith({ address, chainId: 8453 });
  expect(screen.getByDisplayValue(address)).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Copy" }).getAttribute("data-copy")
  ).toBe(address);
});

it("uses existing address labels when the chain RPC is unavailable", async () => {
  mocks.getClient.mockReturnValue({
    getBytecode: vi.fn().mockRejectedValue(new Error("RPC down")),
  });
  mocks.labels.mockResolvedValue(["Known token"]);
  render(param(8453));
  await screen.findByText("Known token");
  expect(mocks.labels).toHaveBeenCalledWith(address, 8453);
  expect(screen.getByDisplayValue(address)).toBeTruthy();
});

it("keeps manual decoding, copy and explorer access when metadata is unavailable", async () => {
  mocks.getClient.mockReturnValue({
    getBytecode: vi.fn().mockRejectedValue(new Error("RPC down")),
  });
  mocks.labels.mockRejectedValue(new Error("Metadata down"));
  render(page());
  await selectChain("8453");
  await decode();
  await waitFor(() => expect(mocks.labels).toHaveBeenCalledWith(address, 8453));
  expect(screen.getByDisplayValue(address)).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Copy" }).getAttribute("data-copy")
  ).toBe(address);
  expect(
    document.querySelector(`a[href$="/8453/${address}"]`)
  ).toBeTruthy();
  expect(mocks.decode).toHaveBeenCalledTimes(1);
});

it.each(["abi", "labels"] as const)(
  "ignores a stale %s response after a network change",
  async (kind) => {
    const slow = deferred<any>();
    mocks.getClient.mockImplementation((chain: number) => ({
      getBytecode:
        chain === 1 && kind === "labels"
          ? vi.fn().mockRejectedValue(new Error("RPC down"))
          : vi.fn().mockResolvedValue("0x01"),
      readContract:
        chain === 1
          ? vi.fn().mockRejectedValue(new Error("No symbol"))
          : vi.fn().mockResolvedValue("BASE-TOKEN"),
    }));
    mocks[kind].mockReturnValue(slow.promise);
    const view = render(param(1));
    await waitFor(() => expect(mocks[kind]).toHaveBeenCalled());
    view.rerender(param(8453));
    await screen.findByText("BASE-TOKEN");
    await act(async () => {
      slow.resolve(kind === "abi" ? { name: "STALE" } : ["STALE"]);
      await slow.promise;
    });
    expect(screen.queryByText("STALE")).toBeNull();
    expect(screen.getByText("BASE-TOKEN")).toBeTruthy();
  }
);

it("does not let a late rejection clear the next chain's metadata", async () => {
  const slow = deferred<string>();
  mocks.getClient.mockImplementation((chain: number) => ({
    getBytecode: vi.fn().mockResolvedValue("0x01"),
    readContract:
      chain === 1
        ? vi.fn().mockReturnValue(slow.promise)
        : vi.fn().mockResolvedValue("BASE-TOKEN"),
  }));
  const view = render(param(1));
  await waitFor(() => expect(mocks.getClient).toHaveBeenCalledWith(1));
  view.rerender(param(8453));
  await screen.findByText("BASE-TOKEN");
  await act(async () => {
    slow.reject(new Error("late failure"));
    await slow.promise.catch(() => {});
  });
  expect(screen.getByText("BASE-TOKEN")).toBeTruthy();
  expect(mocks.abi).not.toHaveBeenCalled();
});

it("hides old labels immediately while the new network lookup is pending", async () => {
  const slow = deferred<string>();
  const view = render(param(1));
  await screen.findByText("ETH-TOKEN");
  mocks.getClient.mockReturnValue({
    getBytecode: vi.fn().mockResolvedValue("0x01"),
    readContract: vi.fn().mockReturnValue(slow.promise),
  });
  view.rerender(param(8453));
  expect(screen.queryByText("ETH-TOKEN")).toBeNull();
  expect(screen.getByDisplayValue(address)).toBeTruthy();
  await act(async () => {
    slow.resolve("BASE-TOKEN");
  });
  await screen.findByText("BASE-TOKEN");
});

it("does not restore token labels after opting out of chain metadata", async () => {
  const slow = deferred<string>();
  mocks.getClient.mockReturnValue({
    getBytecode: vi.fn().mockResolvedValue("0x01"),
    readContract: vi.fn().mockReturnValue(slow.promise),
  });
  const view = render(param(1));
  await waitFor(() => expect(mocks.getClient).toHaveBeenCalled());
  view.rerender(param());
  await act(async () => {
    slow.resolve("STALE");
  });
  expect(screen.queryByText("STALE")).toBeNull();
  expect(screen.getByDisplayValue(address)).toBeTruthy();
});

it("preserves the address-and-network deep-link decoding path", async () => {
  render(page(`?calldata=0x12345678&address=${address}&chainId=8453`));
  await screen.findByText("Decoded calldata");
  expect(mocks.decode).toHaveBeenCalledWith(
    expect.objectContaining({ address, chainId: 8453 })
  );
  expect(screen.queryByRole("combobox", { name: lookupName })).toBeNull();
  expect(screen.getByRole("button", { name: gearName })).toBeTruthy();
});

it("restores the optional metadata network when returning from manual ABI mode", async () => {
  render(page());
  await selectChain("8453");
  await decode();
  await screen.findByText("BASE-TOKEN");
  fireEvent.click(screen.getByText("from ABI"));
  expect(screen.getByText("Input ABI")).toBeTruthy();
  expect(screen.queryByRole("combobox", { name: lookupName })).toBeNull();
  expect(screen.getByRole("button", { name: gearName })).toBeTruthy();
  fireEvent.click(screen.getByText("No ABI"));
  expect((await openLookup()).value).toBe("8453");
  await screen.findByText("BASE-TOKEN");
  expect(mocks.decode).toHaveBeenCalledTimes(1);
});

it("ignores metadata from a previous address on the same chain", async () => {
  const slow = deferred<string>();
  mocks.getClient.mockReturnValueOnce({
    getBytecode: vi.fn().mockResolvedValue("0x01"),
    readContract: vi.fn().mockReturnValue(slow.promise),
  });
  const view = render(param(1));
  await waitFor(() => expect(mocks.getClient).toHaveBeenCalled());
  const nextAddress = "0x0000000000000000000000000000000000000002";
  view.rerender(param(1, nextAddress));
  await screen.findByText("ETH-TOKEN");
  await act(async () => {
    slow.resolve("STALE");
  });
  expect(screen.queryByText("STALE")).toBeNull();
  expect(screen.getByDisplayValue(nextAddress)).toBeTruthy();
});

it("never carries an ENS name or copy value to the next decoded address", async () => {
  const first = "0xab7def16d63c49422bd8692e118ab780eb5410e6";
  const second = "0x20400f8774d5e1a3c34a5e7b1891cd41a77e75c9";
  const nextName = deferred<string | null>();
  mocks.resolve.mockImplementation((a: string) =>
    a === first ? Promise.resolve("walletchan.eth") : nextName.promise
  );
  const view = render(param(undefined, first));
  await screen.findByDisplayValue("walletchan.eth");
  view.rerender(param(undefined, second));
  expect(screen.queryByDisplayValue("walletchan.eth")).toBeNull();
  expect(screen.getByDisplayValue(second)).toBeTruthy();
  expect(document.querySelector('[data-copy="walletchan.eth"]')).toBeNull();
  await act(async () => nextName.resolve(null));
  expect(screen.getByDisplayValue(second)).toBeTruthy();
});

it("ignores a previous address's late ENS response", async () => {
  const oldName = deferred<string | null>();
  const second = "0x20400f8774d5e1a3c34a5e7b1891cd41a77e75c9";
  mocks.resolve.mockImplementation((a: string) =>
    a === address ? oldName.promise : Promise.resolve("current.eth")
  );
  const view = render(param(undefined, address));
  view.rerender(param(undefined, second));
  await screen.findByDisplayValue("current.eth");
  await act(async () => oldName.resolve("walletchan.eth"));
  expect(screen.queryByDisplayValue("walletchan.eth")).toBeNull();
  expect(screen.getByDisplayValue("current.eth")).toBeTruthy();
});

it("clears the previous result while decoding and after a failed replacement", async () => {
  render(page());
  await decode();
  const pending = deferred<any>();
  mocks.decode.mockReturnValueOnce(pending.promise);
  fireEvent.change(screen.getByRole("textbox", { name: "Calldata" }), {
    target: { value: "0x87654321" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Decode" }));
  expect(screen.queryByText("Decoded calldata")).toBeNull();
  expect(screen.queryByDisplayValue(address)).toBeNull();
  await act(async () => pending.reject(new Error("Invalid replacement calldata")));
  expect(screen.queryByText("Decoded calldata")).toBeNull();
  await screen.findByText("Invalid replacement calldata");
});

it("ignores late avatars and failed ENS lookups after changing addresses", async () => {
  const avatar = deferred<string | null>();
  mocks.resolve.mockResolvedValueOnce("walletchan.eth").mockRejectedValueOnce(new Error("ENS unavailable"));
  mocks.avatar.mockReturnValueOnce(avatar.promise);
  const view = render(param(undefined, address));
  await screen.findByDisplayValue("walletchan.eth");
  await waitFor(() => expect(mocks.avatar).toHaveBeenCalledWith("walletchan.eth"));
  const second = "0x20400f8774d5e1a3c34a5e7b1891cd41a77e75c9";
  view.rerender(param(undefined, second));
  await act(async () => avatar.resolve("https://example.test/old-avatar.png"));
  expect(screen.getByDisplayValue(second)).toBeTruthy();
  expect(document.querySelector('img[src="https://example.test/old-avatar.png"]')).toBeNull();
});


it("restores a shared ABI before automatically decoding", async () => {
  const definitions = ["function customAction(uint256 amount)"];
  const calldata = new Interface(definitions).encodeFunctionData("customAction", [42n]);
  mocks.query = new URLSearchParams({ calldata }).toString();
  window.history.replaceState(null, "", `/#${new URLSearchParams({ decode: "1", functions: JSON.stringify(definitions) })}`);
  render(page(mocks.query));
  await waitFor(() => expect(mocks.decode).toHaveBeenCalledWith(expect.objectContaining({
    calldata, abi: definitions,
  })));
  expect(screen.getByText("Input ABI")).toBeTruthy();
});

it("reports malformed shared definitions without decoding with a different ABI", async () => {
  mocks.query = "calldata=0x12345678";
  window.history.replaceState(null, "", "/#decode=1&functions=invalid");
  render(page(mocks.query));
  await screen.findByText("Invalid shared decode link");
  expect(mocks.decode).not.toHaveBeenCalled();
});

it("offers a share link for the completed result", async () => {
  const calldata = new Interface(["function transfer(address)"]).encodeFunctionData("transfer", [address]);
  mocks.query = new URLSearchParams({ calldata }).toString();
  render(page(mocks.query));
  const share = await screen.findByRole("button", { name: "Share result" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(share);
  expect(await screen.findByRole("dialog", { name: "Share result" })).toBeTruthy();
  const input = screen.getByRole("textbox", { name: "Decode link" }) as HTMLInputElement;
  expect(input.readOnly).toBe(true);
  const link = new URL(input.value);
  expect(screen.getByRole("link", { name: "Open decode link" }).getAttribute("href")).toBe(link.toString());
  expect(screen.getByRole("button", { name: "Copy link" }).getAttribute("data-copy")).toBe(link.toString());
  expect(link.searchParams.get("calldata")).toBe(calldata);
  expect(new URLSearchParams(link.hash.slice(1)).get("functions")).toContain("transfer(address)");
});

it.each([[1, "https://etherscan.io"], [8453, "https://basescan.org"]])("links a raw transaction hash to chain %s's block explorer", async (chain, explorer) => {
  const hash = `0x${"ab".repeat(32)}`;
  render(page(`?tx=${hash}&chainId=${chain}`));
  const link = await screen.findByRole("link", { name: "View transaction on block explorer" });
  expect(link.getAttribute("href")).toBe(`${explorer}/tx/${hash}`);
  expect(link.getAttribute("target")).toBe("_blank");
  await act(async () => {});
  const nextChain = chain === 1 ? 8453 : 1;
  fireEvent.change(screen.getByRole("combobox", { name: "Network" }), {
    target: { value: String(nextChain) },
  });
  await waitFor(() => expect(screen.getByRole("link", { name: "View transaction on block explorer" }).getAttribute("href"))
    .toBe(`${nextChain === 1 ? "https://etherscan.io" : "https://basescan.org"}/tx/${hash}`));
  fireEvent.change(screen.getByPlaceholderText("etherscan link / tx hash"), { target: { value: "0x123" } });
  await waitFor(() => expect(screen.queryByRole("link", { name: "View transaction on block explorer" })).toBeNull());
});

it.each([["etherscan.io", 1], ["basescan.org", 8453]])("pasted %s transaction URLs switch No ABI to From Tx and decode on the inferred chain", async (host, chainId) => {
  const hash = `0x${"cd".repeat(32)}`;
  const getTransaction = vi.fn(async () => ({ input: "0x12345678", to: address }));
  mocks.getClient.mockReturnValue({ getTransaction, getTransactionReceipt: vi.fn(async () => ({ logs: [] })) });
  render(page());
  const input = screen.getByRole("textbox", { name: "Calldata" });
  expect(input.getAttribute("placeholder")).toBe("0x calldata or tx url");
  fireEvent.paste(input, { clipboardData: { getData: () => `https://${host}/tx/${hash}?foo=bar#details` } });
  await waitFor(() => expect(getTransaction).toHaveBeenCalledExactlyOnceWith({ hash }));
  expect(mocks.getClient).toHaveBeenCalledWith(chainId);
  expect(screen.queryByRole("textbox", { name: "Calldata" })).toBeNull();
  expect((screen.getByPlaceholderText("etherscan link / tx hash") as HTMLInputElement).value).toBe(`https://${host}/tx/${hash}?foo=bar#details`);
  expect((screen.getByRole("combobox", { name: "Network" }) as HTMLSelectElement).value).toBe(String(chainId));
  await waitFor(() => expect(mocks.decode).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ calldata: "0x12345678", address, chainId })));
});

it("recognizes only known explorer transaction URLs, not lookalike hosts or address links", async () => {
  const { parseTransactionExplorerUrl } = await import("@/lib/contractExplorerInput");
  const hash = `0x${"ab".repeat(32)}`;
  expect(parseTransactionExplorerUrl(`basescan.org/tx/${hash}/`)).toEqual({ hash, chainId: 8453 });
  for (const input of [
    `https://basescan.org.evil.example/tx/${hash}`,
    `https://evil.example/tx/${hash}`,
    `https://user@basescan.org/tx/${hash}`,
    `https://basescan.org/address/${address}`,
    "https://basescan.org/tx/0x123",
  ]) expect(parseTransactionExplorerUrl(input)).toBeNull();
});

it.each([undefined, 1, 8453])("shared address rendering links to Contract Explorer with network %s", async (chainId) => {
  render(param(chainId));
  const link = await screen.findByRole("link", { name: `Open address ${address}` });
  expect(link.getAttribute("href")).toBe(`/${chainId ?? 1}/${address}`);
  expect(link.getAttribute("target")).toBe("_blank");
});


it.each(["alice.gwei", "alice.wei"])("displays the shared primary name %s for decoded and returned addresses", async name => {
  mocks.resolve.mockResolvedValue(name);
  mocks.avatar.mockResolvedValue(null);
  render(param(1));
  await waitFor(() => expect(screen.getByDisplayValue(name)).toBeTruthy());
  expect(mocks.resolve).toHaveBeenCalledWith(address);
  expect(mocks.avatar).toHaveBeenCalledWith(name);
  fireEvent.click(screen.getByRole("button", { name: /^Address$/ }));
  expect(screen.getByDisplayValue(address)).toBeTruthy();
});


it("keeps the clear-signing result mounted across Calldata and Events tabs", async () => {
  const hash = `0x${"ef".repeat(32)}`;
  mocks.getClient.mockReturnValue({
    getTransaction: vi.fn(async () => ({ input: "0x12345678", to: address, from: address, value: 0n })),
    getTransactionReceipt: vi.fn(async () => ({ logs: [] })),
  });
  render(page(`tx=${hash}&chainId=1`));
  const summary = await screen.findByTestId("clear-summary");
  expect(screen.getByText("Clear Signing").closest("[data-clear-signing-scroll]")).toBeNull();
  expect(mocks.clearMount).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole("tab", { name: "Events (0)" }));
  expect(screen.queryByRole("region", { name: "Clear signing test" })).toBeNull();
  expect(screen.getByTestId("clear-summary")).toBe(summary);
  fireEvent.click(screen.getByRole("tab", { name: "Calldata" }));
  expect(screen.getByRole("region", { name: "Clear signing test" })).toBe(summary);
  expect(mocks.clearMount).toHaveBeenCalledTimes(1);
});

it("restores explicit revert links and labels the shared tree without clear signing", async () => {
  mocks.decode.mockResolvedValue({ kind: "revert", functionName: "Panic", signature: "Panic(uint256)", rawArgs: [17n], args: [{ name: "code", baseType: "uint256", type: "uint256", rawValue: 17n, value: "17" }], decodeNote: "Panic 0x11: Arithmetic overflow or underflow." });
  render(page("mode=revert&calldata=0x4e487b71" + "0".repeat(62) + "11"));
  expect(screen.queryByRole("combobox", { name: "Decode as" })).toBeNull();
  await screen.findByText("Decoded revert");
  expect(mocks.decode).toHaveBeenCalledWith(expect.objectContaining({ mode: "revert" }));
  expect(screen.getByText("Revert")).toBeTruthy();
  expect(screen.getByText("Panic 0x11: Arithmetic overflow or underflow.")).toBeTruthy();
  expect(screen.queryByTestId("clear-summary")).toBeNull();
});

it("allows switching revert mode on and off even after decoding a revert", async () => {
  render(page());
  expect(screen.queryByText("Decode as")).toBeNull();
  await decode();
  fireEvent.click(screen.getByRole("button", { name: gearName }));
  const toggle = screen.getByRole("checkbox", { name: "Interpret as revert data?" }) as HTMLInputElement;
  expect(toggle.checked).toBe(false);
  fireEvent.click(toggle);
  expect(toggle.checked).toBe(true);
  expect(toggle.disabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: gearName }));
  mocks.decode.mockResolvedValueOnce({ kind: "revert", functionName: "Denied", signature: "Denied()", rawArgs: [], args: [] });
  fireEvent.click(screen.getByRole("button", { name: "Decode" }));
  await screen.findByText("Decoded revert");
  expect(mocks.decode).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "revert", calldata: "0x12345678" }));
  fireEvent.click(screen.getByRole("button", { name: gearName }));
  const checked = screen.getByRole("checkbox", { name: "Interpret as revert data?" }) as HTMLInputElement;
  expect(checked.checked).toBe(true);
  expect(checked.disabled).toBe(false);
  fireEvent.click(checked);
  expect(checked.checked).toBe(false);
});
it("resets revert mode when new calldata is typed or pasted", async () => {
  render(page());
  fireEvent.click(screen.getByRole("button", { name: gearName }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Interpret as revert data?" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Calldata" }), { target: { value: "0xdeadbeef" } });
  expect((screen.getByRole("checkbox", { name: "Interpret as revert data?" }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole("checkbox", { name: "Interpret as revert data?" }));
  fireEvent.paste(screen.getByRole("textbox", { name: "Calldata" }), { clipboardData: { getData: () => "0x12345678" } });
  await waitFor(() => expect(mocks.decode).toHaveBeenLastCalledWith(expect.objectContaining({ calldata: "0x12345678", mode: "auto" })));
  expect((screen.getByRole("checkbox", { name: "Interpret as revert data?" }) as HTMLInputElement).checked).toBe(false);
});
it("keeps the revert toggle enabled after automatic decoding fails", async () => {
  mocks.decode.mockResolvedValueOnce(null);
  render(page());
  fireEvent.change(screen.getByRole("textbox", { name: "Calldata" }), { target: { value: "0xdeadbeef" } });
  fireEvent.click(screen.getByRole("button", { name: "Decode" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Decode" }).hasAttribute("disabled")).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: gearName }));
  expect((screen.getByRole("checkbox", { name: "Interpret as revert data?" }) as HTMLInputElement).disabled).toBe(false);
});

it("opens the Uniswap revert example with its ABI and decodes without a transaction lookup", async () => {
  mocks.decode.mockResolvedValueOnce({ kind: "revert", functionName: "ExecutionFailed", signature: "ExecutionFailed(uint256,bytes)", rawArgs: [], args: [] });
  render(page());
  fireEvent.click(screen.getByRole("button", { name: decoderRevertSample.label }));
  await screen.findByText("Decoded revert");
  expect(mocks.decode).toHaveBeenCalledWith(expect.objectContaining({ calldata: decoderRevertSample.calldata, abi: decoderRevertSample.abi, mode: "revert" }));
  expect(screen.getByText("Input ABI")).toBeTruthy();
  expect((screen.getByRole("textbox", { name: "Calldata" }) as HTMLInputElement).value).toBe(decoderRevertSample.calldata);
  expect(mocks.getClient).not.toHaveBeenCalled();
  expect(screen.queryByTestId("clear-summary")).toBeNull();
});

it("prefills a plain transaction hash without lookup or URL network until the user chooses", async () => {
  const hash = `0x${"ac".repeat(32)}`;
  const getTransaction = vi.fn(async () => ({ input: "0x12345678", to: address }));
  mocks.getClient.mockReturnValue({ getTransaction, getTransactionReceipt: vi.fn(async () => ({ logs: [] })) });
  render(page(`tx=${hash}`));
  expect((screen.getByPlaceholderText("etherscan link / tx hash") as HTMLInputElement).value).toBe(hash);
  expect(screen.getByRole("combobox", { name: "Network" })).toBeTruthy();
  expect(getTransaction).not.toHaveBeenCalled();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  for (const [update] of mocks.url.mock.calls) expect(update.searchParams.get("chainId")).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "Network" }), { target: { value: "8453" } });
  expect(getTransaction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Decode" }));
  await waitFor(() => expect(getTransaction).toHaveBeenCalledExactlyOnceWith({ hash }));
  expect(mocks.getClient).toHaveBeenCalledWith(8453);
});

it("does not steal focus or close settings when opened before the page autofocus frame", () => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  try {
    render(page());
    const gear = screen.getByRole("button", { name: gearName });
    fireEvent.click(gear);
    const select = screen.getByRole("combobox", { name: lookupName });
    expect(document.activeElement).toBe(select);
    act(() => vi.advanceTimersToNextFrame());
    expect(screen.getByRole("dialog", { name: gearName })).toBeTruthy();
    expect(gear.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(select);
  } finally {
    vi.useRealTimers();
  }
});
