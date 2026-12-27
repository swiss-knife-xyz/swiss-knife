import { ChakraProvider } from "@chakra-ui/react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CoWSwapVerifyPage } from "./CoWSwapVerifyPage";

vi.mock("@/components/NetworkSelect", () => ({ NetworkSelect: () => null }));
vi.mock("@/components/CopyToClipboard", () => ({ CopyToClipboard: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function verify(appData: string) {
  // createWithContext for the WETH/DAI TWAP, with empty factory data.
  const words = [
    "80", "52ed56da04309aca4c3fecc595298d80c2f16bac", "240", "1",
    "6cf1e9ca41f7611def408122793c358a3d11e5a5",
    "62f79fe376b21c736d0dedb2ecc57876fed89ac9bc7faf7b95940ae0648c385b",
    "60", "140",
    "c02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    "6b175474e89094c44da98b954eedeac495271d0f",
    "5256d6d94ed14667fa1661a99f5b142b1e051b8e",
    "14d1120d7b160000", "6194049f30f7200000", "0", "22", "15180", "0",
    appData, "0",
  ];
  const value = "0x0d0d9800" + words.map((w) => w.padStart(64, "0")).join("");
  render(<ChakraProvider><CoWSwapVerifyPage /></ChakraProvider>);
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
  fireEvent.click(screen.getByText("Verify"));
}

it.each([
  "0",
  "b48d38f93eaa084033fc5970bf96e559c33c4cdc07d889ab00b4d63f9590739d",
])("skips the API for empty appData %s", (hash) => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  verify(hash);
  expect(screen.getByText("No custom application metadata")).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
});

it("still looks up custom appData and reports mismatches", async () => {
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ fullAppData: '{"appCode":"test"}' }),
  });
  vi.stubGlobal("fetch", fetch);
  verify("1");
  expect(await screen.findByText("Mismatch")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "https://api.cow.fi/mainnet/api/v1/app_data/0x" + "1".padStart(64, "0")
  );
});
