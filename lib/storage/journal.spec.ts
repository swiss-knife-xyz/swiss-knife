import { expect, it } from "vitest";
import { slotHex } from "./model";
import { normalizeStorageJournal } from "./journal";
import type { StorageTransactionDocument } from "./transaction";
const address = `0x${"11".repeat(20)}`;
const document: StorageTransactionDocument = {
  version: 1,
  source: "geth-prestate-diff",
  chainId: 1337,
  transactionHash: slotHex(1n),
  block: { number: "2", hash: slotHex(2n), parentHash: slotHex(3n) },
  transactionIndex: "0",
  status: "success",
  changes: [],
  accounts: [],
  completeness: "provider-diff",
  warnings: [],
};
const frame = {
  id: 0,
  parent: null,
  type: "CALL",
  code: address,
  storage: address,
  error: false,
};
const write = {
  order: 1,
  frame: 0,
  address,
  space: "persistent",
  slot: slotHex(0n),
  before: slotHex(5n),
  after: slotHex(5n),
  pc: 0,
};
const raw = () => ({
  version: 1,
  transactionHash: document.transactionHash,
  blockHash: document.block.hash,
  transactionIndex: 0,
  partial: false,
  steps: 10,
  frames: [{ ...frame }],
  writes: [{ ...write }],
  hashes: [] as unknown[],
});
it("rejects mismatched transaction identity and forged storage owners", () => {
  expect(() =>
    normalizeStorageJournal({ ...raw(), blockHash: slotHex(99n) }, document)
  ).toThrow(/identity/);
  expect(() =>
    normalizeStorageJournal(
      { ...raw(), writes: [{ ...write, address: `0x${"22".repeat(20)}` }] },
      document
    )
  ).toThrow(/owner/);
});
it("propagates a failed ancestor through an otherwise successful descendant", () => {
  const input = {
    ...raw(),
    frames: [
      frame,
      { ...frame, id: 1, parent: 0, error: true },
      { ...frame, id: 2, parent: 1 },
    ],
    writes: [{ ...write, frame: 2, after: slotHex(8n) }],
  };
  expect(normalizeStorageJournal(input, document).writes[0].outcome).toBe(
    "rolled-back"
  );
  expect(normalizeStorageJournal(input, document).completeness).toBe(
    "complete"
  );
});
it("downgrades inconsistent details rather than replacing the authoritative committed diff", () => {
  const committed = {
    ...document,
    changes: [
      {
        address: address as `0x${string}`,
        slot: slotHex(0n),
        before: slotHex(5n),
        after: slotHex(7n),
      },
    ],
  };
  const result = normalizeStorageJournal(raw(), committed);
  expect(result.completeness).toBe("partial");
  expect(result.writes[0].restored).toBeUndefined();
  expect(committed.changes[0].after).toBe(slotHex(7n));
});
it("bounds preimage bytes and rejects impossible write ordering", () => {
  expect(() =>
    normalizeStorageJournal(
      {
        ...raw(),
        hashes: [
          { frame: 0, address, order: 2, input: `0x${"00".repeat(4097)}` },
        ],
      },
      document
    )
  ).toThrow(/limit/);
  expect(() =>
    normalizeStorageJournal({ ...raw(), writes: [write, write] }, document)
  ).toThrow(/order/);
  expect(() =>
    normalizeStorageJournal(
      { ...raw(), frames: [{ ...frame, parent: 0 }] },
      document
    )
  ).toThrow(/frame/);
});
