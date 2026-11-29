// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import { StorageViews, type StorageRow } from "./StorageViews";
afterEach(cleanup);
const row: StorageRow = {
  id: "counter",
  location: {
    label: "counter",
    slot: 0n,
    offset: 0,
    type: "uint256",
    path: [],
    declaration: 0,
  },
  value: { kind: "scalar", type: "uint256", value: "5", raw: "0x00" },
};
function Harness() {
  const [selected, setSelected] = useState<string>();
  return (
    <ChakraProvider>
      <StorageViews
        view="table"
        rows={[row]}
        selected={selected}
        expandedRow={selected}
        onSelect={(next) =>
          setSelected(selected === next.id ? undefined : next.id)
        }
        expanded={<button>Query</button>}
      />
    </ChakraProvider>
  );
}
it("opens inline details from any table cell and toggles them with the keyboard", () => {
  render(<Harness />);
  const entry = screen.getByRole("row", { name: "Inspect counter" });
  expect(
    screen.queryByRole("region", { name: "Selected storage variable" })
  ).toBeNull();
  fireEvent.click(within(entry).getByText("5"));
  expect(entry.getAttribute("aria-expanded")).toBe("true");
  const details = screen.getByRole("region", {
    name: "Selected storage variable",
  });
  expect(entry.nextElementSibling?.contains(details)).toBe(true);
  fireEvent.click(within(details).getByRole("button", { name: "Query" }));
  expect(entry.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(entry, { key: "Enter" });
  expect(entry.getAttribute("aria-expanded")).toBe("false");
});
