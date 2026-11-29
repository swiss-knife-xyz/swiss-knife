// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { StorageSnapshotImport } from "./StorageSnapshotImport";
import { exportStorageSnapshot } from "@/lib/storage/export";
import { slotHex } from "@/lib/storage/model";
afterEach(cleanup);
it("reviews paged offline claims without fetching or replacing the live inspector", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    render(
      <ChakraProvider>
        <StorageSnapshotImport />
      </ChakraProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Import snapshot" }));
    const file = exportStorageSnapshot(
      {
        chainId: 1,
        address: `0x${"11".repeat(20)}`,
        endpoint: "secret",
        block: { number: 10n, hash: slotHex(10n) },
      },
      undefined,
      Array.from({ length: 51 }, (_, i) => ({
        location: {
          slot: BigInt(i),
          offset: 0,
          type: "uint256",
          label: `entry${i}`,
          path: [],
        },
        value: {
          kind: "scalar",
          type: "uint256",
          value: String(i),
          raw: slotHex(BigInt(i)),
        },
      }))
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: file } });
    fireEvent.click(screen.getByRole("button", { name: "Review snapshot" }));
    expect(
      screen.getByText("Imported snapshot · offline, unverified")
    ).toBeTruthy();
    expect(screen.queryByText("entry50")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Next imported entries" })
    );
    expect(screen.getByText("entry50")).toBeTruthy();
    expect(screen.queryByText("entry0")).toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "{}" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Review snapshot" }));
    });
    expect(screen.getByRole("alert").textContent).toContain(
      "Invalid storage snapshot"
    );
    expect(
      screen.queryByText("Imported snapshot · offline, unverified")
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
