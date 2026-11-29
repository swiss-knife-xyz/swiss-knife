import { afterEach, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keccak256, concatHex, type Hex } from "viem";
import { StorageIndexStore } from "./indexStore";
import { slotHex, type LayoutArtifact } from "./model";
import type { StorageIndexConfig } from "./historyModel";
import type { StorageTransactionDocument } from "./transaction";
import type { StorageJournal } from "./journal";
import { recoverObservedStoragePaths } from "./preimages";
import { indexJournalPaths } from "./indexer";
const address = `0x${"11".repeat(20)}` as Hex;
const config: StorageIndexConfig = {
  version: 1,
  chainId: 1337,
  genesisHash: slotHex(99n),
  sourceId: "a".repeat(64),
  sourceLabel: "Local Geth",
  addresses: [address],
  confirmations: "0",
  details: true,
};
const stores: StorageIndexStore[] = [],
  dirs: string[] = [];
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "ethsh-index-"));
  dirs.push(dir);
  const path = join(dir, "index.sqlite");
  const store = new StorageIndexStore(path, config);
  stores.push(store);
  return { store, path };
}
afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});
function document(
  number: bigint,
  index = 0n,
  slot = slotHex(0n)
): StorageTransactionDocument {
  return {
    version: 1,
    source: "geth-prestate-diff",
    chainId: 1337,
    transactionHash: slotHex(number * 100n + index),
    block: {
      number: number.toString(),
      hash: slotHex(number),
      parentHash: slotHex(number - 1n),
    },
    transactionIndex: index.toString(),
    status: "success",
    changes: [{ address, slot, before: slotHex(0n), after: slotHex(7n) }],
    accounts: [],
    completeness: "provider-diff",
    warnings: [],
  };
}
function block(store: StorageIndexStore, number: bigint) {
  store.beginBlock(number, slotHex(number), slotHex(number - 1n));
  store.addTransaction(document(number));
  store.finishBlock(number, slotHex(number), true);
}
it("persists atomic block evidence across a real database restart and pages without rounding heights", () => {
  const { store, path } = setup();
  const large = 9007199254740995n;
  block(store, large);
  block(store, large + 1n);
  const first = store.changes(address, slotHex(0n), undefined, 1);
  expect(first.items[0].block.number).toBe((large + 1n).toString());
  expect(first.nextCursor).toBeDefined();
  const reopened = new StorageIndexStore(path, undefined, true);
  stores.push(reopened);
  expect(
    reopened.changes(address, slotHex(0n), first.nextCursor, 1).items[0].block
      .number
  ).toBe(large.toString());
  expect(
    reopened.evidence(address, document(large).transactionHash).document
  ).toEqual(document(large));
  expect(JSON.stringify(reopened.coverage(address))).not.toContain(
    config.sourceId
  );
});
it("rejects source/contract policy mixing even when chain IDs match", () => {
  const { path } = setup();
  expect(
    () => new StorageIndexStore(path, { ...config, sourceId: "b".repeat(64) })
  ).toThrow(/differs/);
  expect(
    () =>
      new StorageIndexStore(path, {
        ...config,
        addresses: [address, `0x${"22".repeat(20)}`],
      })
  ).toThrow(/differs/);
});
it("keeps gaps explicit, merges filled ranges and cascades orphaned evidence on rollback", () => {
  const { store } = setup();
  block(store, 1n);
  block(store, 3n);
  expect(store.coverage(address).ranges.map((r) => [r.from, r.to])).toEqual([
    ["1", "1"],
    ["3", "3"],
  ]);
  block(store, 2n);
  expect(store.coverage(address).ranges.map((r) => [r.from, r.to])).toEqual([
    ["1", "3"],
  ]);
  store.rollbackFrom(3n);
  expect(store.coverage(address).ranges.map((r) => [r.from, r.to])).toEqual([
    ["1", "2"],
  ]);
  expect(store.changes(address, slotHex(0n)).items).toHaveLength(2);
  expect(() => store.evidence(address, document(3n).transactionHash)).toThrow(
    /No indexed/
  );
});
it("does not expose partially collected blocks or reuse a cursor after index changes", () => {
  const { store, path } = setup();
  block(store, 1n);
  block(store, 2n);
  const cursor = store.changes(address, slotHex(0n), undefined, 1).nextCursor;
  store.beginBlock(3n, slotHex(3n), slotHex(2n));
  store.addTransaction(document(3n));
  const reader = new StorageIndexStore(path, undefined, true);
  stores.push(reader);
  expect(reader.changes(address, slotHex(0n)).items).toHaveLength(2);
  store.abortBlock();
  expect(store.block(3n)).toBeUndefined();
  block(store, 3n);
  expect(() => store.changes(address, slotHex(0n), cursor)).toThrow(
    /changed during paging/
  );
});
it("persists canonical typed preimage paths separately from layout and raw evidence", async () => {
  const { store } = setup();
  const input = concatHex([slotHex(42n), slotHex(1n)]),
    slot = keccak256(input);
  const artifact: LayoutArtifact = {
    version: 1,
    chainId: 1337,
    address,
    name: "Fixture",
    runtimeMatch: "manual",
    runtimeBytecode: "0x6000",
    warnings: [],
    scopes: [
      {
        id: "root",
        label: "Root",
        root: "0",
        provenance: "manual",
        layout: {
          storage: [{ label: "balances", slot: "1", offset: 0, type: "m" }],
          types: {
            u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
            m: {
              label: "mapping(uint256 => uint256)",
              encoding: "mapping",
              numberOfBytes: "32",
              key: "u",
              value: "u",
            },
          },
        },
      },
    ],
  };
  const doc = document(1n, 0n, slot);
  const journal: StorageJournal = {
    version: 1,
    transactionHash: doc.transactionHash,
    blockHash: doc.block.hash,
    completeness: "complete",
    steps: 3,
    notes: [],
    frames: [
      {
        id: 0,
        parent: null,
        type: "CALL",
        code: address,
        storage: address,
        runtime: "0x6000",
        error: false,
        rolledBack: false,
      },
    ],
    writes: [],
    hashes: [
      { order: 1, frame: 0, address, input, hash: slot, rolledBack: false },
      { order: 2, frame: 0, address, input, hash: slot, rolledBack: false },
    ],
  };
  store.beginBlock(1n, doc.block.hash, doc.block.parentHash);
  store.addTransaction(doc, journal);
  const key = store.cacheLayout(artifact);
  for (const path of await recoverObservedStoragePaths(
    artifact.scopes[0],
    journal,
    address
  ))
    store.addPath(
      doc.transactionHash,
      address,
      journal,
      key,
      path,
      "manual:trace-preimage"
    );
  store.finishBlock(1n, doc.block.hash, true);
  expect(store.keys(address).items[0]).toMatchObject({
    label: "balances[42]",
    slot,
    provenance: "manual:trace-preimage",
    order: 2,
  });
  const first = store.preimages(address, undefined, false, 1);
  expect(first.items[0].order).toBe(2);
  expect(
    store.preimages(address, first.nextCursor, false, 1).items[0].order
  ).toBe(1);
  const original = store.changes(address, slot).items;
  const corrected = structuredClone(artifact);
  corrected.scopes[0].layout.storage[0].label = "correctedBalances";
  store.cacheLayout(corrected);
  const revisionBeforeRelabel = store.revision();
  await expect(
    store.rebuildPaths(1n, 1n, async (evidence) => {
      if (evidence.journal)
        await indexJournalPaths(
          store,
          evidence.journal,
          undefined,
          new AbortController().signal
        );
      throw new DOMException("Cancelled", "AbortError");
    })
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(store.revision()).toBe(revisionBeforeRelabel);
  expect(store.keys(address).items[0].label).toBe("balances[42]");
  expect(store.changes(address, slot).items).toEqual(original);
  await store.rebuildPaths(1n, 1n, async (evidence) => {
    if (evidence.journal)
      await indexJournalPaths(
        store,
        evidence.journal,
        undefined,
        new AbortController().signal
      );
  });
  expect(store.keys(address).items[0].label).toBe("correctedBalances[42]");
  expect(store.changes(address, slot).items).toEqual(original);
  store.rollbackFrom(1n);
  expect(store.keys(address).items).toHaveLength(0);
  expect(store.layout(address, "0x6000")?.artifact.name).toBe("Fixture");
});

it("pages more than fifty canonical changes without missing or duplicating transaction identities", () => {
  const { store } = setup();
  for (let n = 1n; n <= 57n; n++) block(store, n);
  const first = store.changes(address, slotHex(0n));
  expect(first.items).toHaveLength(50);
  const second = store.changes(address, slotHex(0n), first.nextCursor);
  expect(second.items).toHaveLength(7);
  expect(second.nextCursor).toBeUndefined();
  const all = [...first.items, ...second.items];
  expect(new Set(all.map((item) => item.transactionHash)).size).toBe(57);
  expect(all.map((item) => item.block.number)).toEqual(
    Array.from({ length: 57 }, (_, i) => String(57 - i))
  );
});
