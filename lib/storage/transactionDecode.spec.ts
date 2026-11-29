import { expect, it, vi } from "vitest";
import { slotHex, type LayoutArtifact, type StorageScope } from "./model";
import {
  decodeTransactionSide,
  transactionBoundaryWord,
  validateTransactionWitness,
} from "./transactionDecode";
import {
  normalizeStoragePrestate,
  type StorageTransactionDocument,
} from "./transaction";
const address = `0x${"11".repeat(20)}` as const;
const document: StorageTransactionDocument = {
  version: 1,
  source: "geth-prestate-diff",
  chainId: 1337,
  transactionHash: slotHex(1n),
  block: { number: "2", hash: slotHex(2n), parentHash: slotHex(3n) },
  transactionIndex: "0",
  status: "success",
  changes: [
    { address, slot: slotHex(0n), before: slotHex(2n), after: slotHex(4n) },
  ],
  accounts: [{ address, beforeCode: "0x6000", lifecycle: "existing" }],
  completeness: "provider-diff",
  warnings: [],
};
const scope: StorageScope = {
  id: "root",
  label: "Root",
  root: "0",
  provenance: "sourcify",
  layout: {
    storage: [{ label: "counter", slot: "0", offset: 0, type: "u" }],
    types: {
      u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
    },
  },
};
const layoutResolver = vi.fn(
  async (address: string, runtime: `0x${string}`): Promise<LayoutArtifact> => ({
    version: 1,
    chainId: 1337,
    address,
    runtimeMatch: "exact_match",
    runtimeBytecode: runtime,
    name: "Counter",
    scopes: [scope],
    warnings: [],
  })
);
it("decodes raw authoritative words using code known at each boundary without block reads", async () => {
  const args = {
    document,
    change: document.changes[0],
    layoutResolver,
    signal: new AbortController().signal,
  };
  expect(
    (await decodeTransactionSide({ ...args, side: "before" })).fields[0].value
      ?.value
  ).toBe("2");
  expect(
    (await decodeTransactionSide({ ...args, side: "after" })).fields[0].value
      ?.value
  ).toBe("4");
});
it("rejects witness identity, code and before-word disagreement", () => {
  const witness = normalizeStoragePrestate(
    { [address]: { code: "0x6000", storage: { "0x0": "0x2" } } },
    document
  );
  validateTransactionWitness(document, witness);
  expect(() =>
    validateTransactionWitness(document, {
      ...witness,
      blockHash: slotHex(77n),
    })
  ).toThrow(/identity/);
  expect(() =>
    validateTransactionWitness(
      document,
      normalizeStoragePrestate({ [address]: { code: "0x6001" } }, document)
    )
  ).toThrow(/code disagrees/);
  expect(() =>
    validateTransactionWitness(
      document,
      normalizeStoragePrestate(
        { [address]: { storage: { "0x0": "0x9" } } },
        document
      )
    )
  ).toThrow(/word disagrees/);
});
it("treats absent touched words as unknown instead of applying diff omission semantics", () => {
  const witness = normalizeStoragePrestate(
    { [address]: { storage: { "0x5": "0x0" } } },
    document
  );
  expect(
    transactionBoundaryWord(document, witness, address, 5n, "before")
  ).toBe(slotHex(0n));
  expect(() =>
    transactionBoundaryWord(document, witness, address, 6n, "before")
  ).toThrow(/not collected/);
});
it("does not relabel an absent/deleted account with the other side's runtime", async () => {
  const created = {
    ...document,
    accounts: [
      { address, afterCode: "0x6000" as const, lifecycle: "created" as const },
    ],
  };
  const before = await decodeTransactionSide({
    document: created,
    change: created.changes[0],
    side: "before",
    layoutResolver,
    signal: new AbortController().signal,
  });
  expect(before.fields).toHaveLength(0);
  expect(before.contexts).toHaveLength(0);
});
