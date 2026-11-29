// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
vi.mock("next/dynamic", () => ({
  default:
    () =>
    ({ value, onChange }: { value: string; onChange(value: string): void }) => (
      <input
        aria-label="Date and time (UTC)"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    ),
}));
import { StorageSnapshotSettings } from "./StorageSnapshotSettings";
afterEach(cleanup);
function Harness() {
  const [mode, setMode] = useState<"block" | "time">("block");
  const [block, setBlock] = useState("");
  const [time, setTime] = useState("");
  return (
    <ChakraProvider>
      <StorageSnapshotSettings
        mode={mode}
        onModeChange={setMode}
        block={block}
        onBlockChange={setBlock}
        time={time}
        onTimeChange={setTime}
        onClear={() => {
          setMode("block");
          setBlock("");
          setTime("");
        }}
        loading={false}
      />
    </ChakraProvider>
  );
}
it("applies a block only with Set and discards edits when closed", async () => {
  render(<Harness />);
  const gear = screen.getByRole("button", { name: "Snapshot settings" });
  fireEvent.click(gear);
  const input = await screen.findByRole("textbox", { name: "Block number" });
  fireEvent.change(input, { target: { value: "26513725" } });
  expect(gear.getAttribute("title")).toBe("Snapshot: Latest");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(gear);
  expect(
    (
      (await screen.findByRole("textbox", {
        name: "Block number",
      })) as HTMLInputElement
    ).value
  ).toBe("");
  fireEvent.change(screen.getByRole("textbox", { name: "Block number" }), {
    target: { value: "26513725" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Set" }));
  await waitFor(() => expect(gear.getAttribute("aria-expanded")).toBe("false"));
  expect(gear.getAttribute("title")).toBe("Snapshot: Block 26513725");
  fireEvent.click(gear);
  fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
  expect(gear.getAttribute("title")).toBe("Snapshot: Latest");
});
it("keeps date and mode changes pending until Set and clears immediately", async () => {
  render(<Harness />);
  const gear = screen.getByRole("button", { name: "Snapshot settings" });
  fireEvent.click(gear);
  fireEvent.change(
    await screen.findByRole("combobox", { name: "Snapshot selection mode" }),
    { target: { value: "time" } }
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Date and time (UTC)" }),
    { target: { value: "2026-11-28T00:00:00" } }
  );
  expect(gear.getAttribute("title")).toBe("Snapshot: Latest");
  fireEvent.click(screen.getByRole("button", { name: "Set" }));
  expect(gear.getAttribute("title")).toBe("Snapshot: 2026-11-28 00:00:00 UTC");
  fireEvent.click(gear);
  fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
  expect(gear.getAttribute("title")).toBe("Snapshot: Latest");
});
