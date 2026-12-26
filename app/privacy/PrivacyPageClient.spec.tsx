import { ChakraProvider } from "@chakra-ui/react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PrivacyPageClient from "./PrivacyPageClient";
import { privacyProtocols, getPrivacyGroups } from "./data";

vi.mock("@/components/Layout", () => ({
  Layout: ({ children }: { children: React.ReactNode }) => children,
}));

afterEach(cleanup);

it("groups both Tacit products and keeps mainnet V2 separate from V1", () => {
  const groups = getPrivacyGroups("Shielded pools");
  expect(
    groups.find((g) => g.id === "tacit")?.entries.map((p) => p.id)
  ).toEqual(["tacit-starfish", "tacit-pay"]);
  const pools = groups.find((g) => g.id === "privacy-pools")!.entries;
  expect(pools.map((p) => p.version)).toEqual(["V1", "V2"]);
  expect(pools[1]).toMatchObject({
    status: "Mainnet",
    networks: [
      "Ethereum",
      "BNB Chain",
      "Citrea",
      "Optimism",
      "Base",
      "Arbitrum",
      "Robinhood Chain",
    ],
    depositsByNetwork: {
      Ethereum: ["ETH", "ppETH", "ppUSDC", "ppUSDT"],
      Citrea: ["cBTC"],
      Base: ["ETH", "ppETH", "ppUSDC", "USDT"],
    },
  });
  expect(JSON.stringify(pools[1])).not.toMatch(/sepolia|testnet/i);
  expect(new Set(privacyProtocols.map((p) => p.id)).size).toBe(
    privacyProtocols.length
  );
});

it("keeps desktop rows, mobile cards and details in sync across views", () => {
  const page = render(
    <ChakraProvider>
      <PrivacyPageClient externalDashboards={[]} />
    </ChakraProvider>
  );
  const select = (label: string) =>
    fireEvent.click(page.getByRole("button", { name: label }));
  const table = () => within(page.getByRole("table", { hidden: true }));
  expect(table().getAllByRole("row", { hidden: true })).toHaveLength(
    privacyProtocols.length + 1
  );
  const [header, firstRow] = table().getAllByRole("row", { hidden: true });
  const stickyHeader = header.parentElement!;
  const scroller = firstRow.parentElement!.parentElement!;
  expect(getComputedStyle(stickyHeader).position).toBe("sticky");
  fireEvent.scroll(scroller, { target: { scrollLeft: 175 } });
  expect(stickyHeader.scrollLeft).toBe(175);
  for (const row of [header, firstRow]) {
    Array.from(row.children).forEach((cell, index) => {
      expect(getComputedStyle(cell).borderLeftWidth === "1px").toBe(index >= 2);
    });
  }
  expect(table().getByAltText("Umbra Cash logo").getAttribute("src")).toBe(
    "/external/umbra.png"
  );
  select("Stealth addresses");
  expect(table().getAllByRole("row", { hidden: true })).toHaveLength(4);
  expect(page.getAllByLabelText("Open Umbra Cash")).toHaveLength(2);
  expect(page.queryByText("Tacit Starfish")).toBeNull();
  select("Privacy");
  expect(table().getAllByText("One-time address")).toHaveLength(3);
  expect(
    page
      .getByRole("button", { name: "Stealth addresses" })
      .getAttribute("aria-pressed")
  ).toBe("true");
  select("Confidential tokens");
  expect(table().getByText("Encrypted")).toBeTruthy();
  expect(table().getAllByText("Public")).toHaveLength(2);
  select("Private payments");
  expect(table().getByText("Node pays")).toBeTruthy();
  select("Shielded pools");
  select("Fees");
  expect(table().getAllByText("~0.1% + gas")).toHaveLength(2);
  expect(table().getByText("Tacit Pay")).toBeTruthy();
  select("All");
  expect(table().getAllByRole("row", { hidden: true })).toHaveLength(
    privacyProtocols.length + 1
  );
}, 15000);
