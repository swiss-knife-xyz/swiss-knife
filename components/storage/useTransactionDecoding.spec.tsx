// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useTransactionDecoding, changeKey } from "./useTransactionDecoding";
import { slotHex } from "@/lib/storage/model";
import type { StorageTransactionDocument } from "@/lib/storage/transaction";
const mocks = vi.hoisted(() => ({ decode: vi.fn() }));
vi.mock("@/lib/storage/transactionDecode", () => ({
  decodeTransactionSide: mocks.decode,
}));
vi.mock("@/lib/storage/layout", () => ({
  resolveStorageLayout: vi.fn(),
  discoverStorageNamespaces: vi.fn(),
}));
afterEach(() => {
  cleanup();
  mocks.decode.mockReset();
});
const address = `0x${"11".repeat(20)}` as const;
const doc = {
  chainId: 1,
  transactionHash: slotHex(1n),
  changes: Array.from({ length: 6 }, (_, i) => ({
    address,
    slot: slotHex(BigInt(i)),
    before: slotHex(1n),
    after: slotHex(2n),
  })),
} as StorageTransactionDocument;
const side = (label: string) => ({
  side: "before",
  fields: [{ label }],
  contexts: [],
  notes: [],
  needsWitness: false,
});
it("publishes names independently without waiting for slower slots and bounds workers", async () => {
  let release!: () => void;
  const pending = new Promise<void>((r) => (release = r));
  mocks.decode.mockImplementation(async ({ change }) => {
    if (change.slot === slotHex(0n)) await pending;
    return side(`balance-${change.slot}`);
  });
  const witness = vi.fn();
  const { result } = renderHook(() =>
    useTransactionDecoding(doc, undefined, 0, witness)
  );
  await waitFor(() =>
    expect(
      result.current[changeKey(doc.changes[1])]?.before?.fields[0].label
    ).toContain("balance-")
  );
  expect(result.current[changeKey(doc.changes[0])]).toBeUndefined();
  await act(async () => release());
  await waitFor(() => expect(Object.keys(result.current)).toHaveLength(6));
  expect(witness).not.toHaveBeenCalled();
});
it("starts no more than three rows and ignores results after the transaction changes", async () => {
  let release!: () => void;
  const pending = new Promise<void>((r) => (release = r));
  mocks.decode.mockImplementation(async () => {
    await pending;
    return side("old balance");
  });
  const witness = vi.fn();
  const { result, rerender } = renderHook(
    ({ document }) => useTransactionDecoding(document, undefined, 0, witness),
    {
      initialProps: { document: doc as StorageTransactionDocument | undefined },
    }
  );
  await waitFor(() => expect(mocks.decode).toHaveBeenCalledTimes(6)); // two boundaries per worker
  rerender({ document: undefined });
  await act(async () => release());
  expect(result.current).toEqual({});
  expect(mocks.decode).toHaveBeenCalledTimes(6);
});
