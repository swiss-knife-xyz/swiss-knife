import { ChakraProvider } from "@chakra-ui/react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WinterQfBanner } from "./WinterQfBanner";
import Home from "@/app/page";
import { Navbar } from "./Navbar";

vi.mock("@/hooks/useAddressBook", () => ({
  useAddressBook: () => ({ openDrawer: vi.fn() }),
}));
vi.mock("./ToolsMenu", () => ({ ToolsMenu: () => null }));
vi.mock("./HomePage/HeroSection", () => ({ HeroSection: () => null }));
vi.mock("./HomePage/ToolsGrid", () => ({ ToolsGrid: () => null }));
vi.mock("./HomePage/TestimonialSection", () => ({
  TestimonialSection: () => null,
}));
vi.mock("./HomePage/SupportersPage", () => ({ SupportersPage: () => null }));
vi.mock("./Footer", () => ({ Footer: () => null }));

const end = Date.parse("2027-01-11T09:59:00Z");

function mount() {
  return render(
    <ChakraProvider>
      <div data-testid="host">
        <WinterQfBanner />
      </div>
    </ChakraProvider>
  ).getByTestId("host");
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("links to round 239 with a stable accessible deadline as seconds tick", () => {
  vi.setSystemTime(end - 90061000);
  mount();
  const link = screen.getByRole("link", {
    name: /Support ETH.sh.*Giveth.*09:59 UTC/i,
  });
  expect(link.getAttribute("href")).toBe(
    "https://www.giveth.io/project/ethsh?roundId=239"
  );
  expect(screen.getByText("1d 01h 01m 01s").getAttribute("aria-hidden")).toBe(
    "true"
  );
  act(() => vi.advanceTimersByTime(1000));
  expect(link.textContent).toContain("1d 01h 01m 00s");
});

it("removes the whole row exactly at cutoff even between ticks", () => {
  vi.setSystemTime(end - 1250);
  const container = mount();
  act(() => vi.advanceTimersByTime(1249));
  expect(screen.getByRole("link").textContent).toContain("01s");
  act(() => vi.advanceTimersByTime(1));
  expect(container.firstChild).toBeNull();
});

it.each([0, 1, 86400000])(
  "renders nothing on refresh at end + %i ms",
  (offset) => {
    vi.setSystemTime(end + offset);
    expect(renderToString(<WinterQfBanner />)).toBe("");
    expect(mount().firstChild).toBeNull();
  }
);

it("rechecks the clock when a suspended page returns", () => {
  vi.setSystemTime(end - 60000);
  expect(renderToString(<WinterQfBanner />)).toBe("");
  const container = mount();
  vi.setSystemTime(end + 1);
  fireEvent(window, new Event("pageshow"));
  expect(container.firstChild).toBeNull();
});

it("places one banner above home navigation and directly below tool navigation on a round trip", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
  vi.setSystemTime(end - 60000);
  const { rerender } = render(<Home />, { wrapper: ChakraProvider });
  const banner = () => screen.getByRole("link", { name: /Support ETH.sh/ });
  expect(banner().nextElementSibling).toBe(screen.getByRole("navigation"));
  rerender(<Navbar />);
  expect(
    banner().previousElementSibling?.contains(
      screen.getByRole("button", { name: "Open address book" })
    )
  ).toBe(true);
  rerender(<Home />);
  expect(banner().nextElementSibling).toBe(screen.getByRole("navigation"));
});
