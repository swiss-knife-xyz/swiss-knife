// Explicit operator backfill. It never reads browser saved-chain settings.
import { keccak256, type Hex } from "viem";
import {
  collectStorageTransaction,
  traceObject,
  type StorageTraceRpc,
} from "./transaction";
import {
  collectStorageJournal,
  type JournalFrame,
  type StorageJournal,
} from "./journal";
import { fetchSourcifyLayout, associateRuntime } from "./sourcify";
import { recoverObservedStoragePaths } from "./preimages";
import { StorageIndexStore } from "./indexStore";
import type { LayoutArtifact } from "./model";
const HASH = /^0x[\da-f]{64}$/;
function hash(value: unknown): Hex {
  if (typeof value !== "string" || !HASH.test(value))
    throw new Error("Invalid canonical block identity.");
  return value as Hex;
}
export async function indexBlock(rpc: StorageTraceRpc, number: bigint) {
  const raw = traceObject(
    await rpc(
      "eth_getBlockByNumber",
      [`0x${number.toString(16)}`, false],
      2 * 1024 * 1024
    )
  );
  if (
    typeof raw.number !== "string" ||
    !/^0x[\da-f]+$/i.test(raw.number) ||
    BigInt(raw.number) !== number ||
    !Array.isArray(raw.transactions) ||
    raw.transactions.length > 10000
  )
    throw new Error(
      "Canonical block is unavailable or exceeds the backfill transaction limit."
    );
  return {
    number,
    hash: hash(raw.hash),
    parentHash: hash(raw.parentHash),
    transactions: raw.transactions.map(hash),
  };
}
export async function reconcileStorageIndex(
  store: StorageIndexStore,
  rpc: StorageTraceRpc,
  signal: AbortSignal
) {
  let changed = false;
  const latest = traceObject(
    await rpc("eth_getBlockByNumber", ["latest", false], 2 * 1024 * 1024)
  );
  if (typeof latest.number !== "string" || !/^0x[\da-f]+$/i.test(latest.number))
    throw new Error("Cannot establish the canonical head for reconciliation.");
  const head = BigInt(latest.number);
  // Every separated range has its own canonical anchor. Checking only the latest
  // range could leave orphaned older ranges hidden behind an unindexed gap.
  for (const range of store.ranges()) {
    signal.throwIfAborted();
    const end = BigInt(String(range.end));
    const current = end <= head ? await indexBlock(rpc, end) : undefined;
    if (current?.hash === range.end_hash) continue;
    let previous = store.atOrBefore(end < head ? end : head);
    let remaining = 128 - store.countAbove(head);
    while (previous && remaining-- > 0) {
      signal.throwIfAborted();
      const block = await indexBlock(rpc, BigInt(String(previous.number)));
      if (block.hash === previous.hash) break;
      previous = store.previousBlock(BigInt(String(previous.number)));
    }
    if (remaining < 0)
      throw new Error(
        "Reorg exceeds the automatic 128 indexed-block rollback limit. Review the source before a larger reconciliation."
      );
    store.rollbackFrom(previous ? BigInt(String(previous.number)) + 1n : 0n);
    changed = true;
    // Later ranges were removed by rollback. Re-read anchors on the next run.
    break;
  }
  store.markChecked();
  return changed;
}
export type IndexLayoutResolver = (
  frame: JournalFrame,
  signal: AbortSignal
) => Promise<LayoutArtifact | undefined>;
export function sourcifyIndexResolver(chainId: number): IndexLayoutResolver {
  const unavailable = new Set<string>();
  let attempts = 0;
  return async (frame, signal) => {
    if (!frame.runtime || frame.runtime === "0x") return;
    const key = `${frame.code}:${keccak256(frame.runtime)}`;
    if (unavailable.has(key)) return;
    if (++attempts > 128) return;
    try {
      return associateRuntime(
        await fetchSourcifyLayout(chainId, frame.code, signal),
        frame.runtime
      );
    } catch {
      signal.throwIfAborted();
      unavailable.add(key);
    }
  };
}
export async function indexJournalPaths(
  store: StorageIndexStore,
  journal: StorageJournal,
  resolver: IndexLayoutResolver | undefined,
  signal: AbortSignal
) {
  const handled = new Set<string>();
  for (const frame of journal.frames) {
    signal.throwIfAborted();
    if (!frame.runtime || frame.runtime === "0x" || !store.owns(frame.storage))
      continue;
    const key = `${frame.storage}:${frame.code}:${keccak256(frame.runtime)}`;
    if (handled.has(key)) continue;
    handled.add(key);
    let cached = store.layout(frame.code, frame.runtime);
    if (!cached && resolver) {
      const artifact = await resolver(frame, signal);
      if (artifact) {
        if (
          artifact.address.toLowerCase() !== frame.code ||
          artifact.runtimeBytecode !== frame.runtime ||
          artifact.chainId !== store.config.chainId
        )
          throw new Error(
            "Indexed layout disagrees with observed executed code."
          );
        cached = { key: store.cacheLayout(artifact), artifact };
      }
    }
    if (!cached) continue;
    // Hashes from unrelated implementations are not evidence for this code's
    // declared key types, even when they wrote the same proxy owner.
    const evidence = {
      ...journal,
      hashes: journal.hashes.filter(
        (h) =>
          h.address === frame.storage &&
          journal.frames[h.frame]?.code === frame.code &&
          journal.frames[h.frame]?.runtime === frame.runtime
      ),
    };
    for (const scope of cached.artifact.scopes) {
      const paths = await recoverObservedStoragePaths(
        scope,
        evidence,
        frame.storage
      );
      for (const path of paths)
        store.addPath(
          journal.transactionHash,
          frame.storage,
          journal,
          cached.key,
          path,
          `${scope.provenance}:trace-preimage`
        );
    }
  }
}

export async function backfillStorageIndex(options: {
  store: StorageIndexStore;
  rpc: StorageTraceRpc;
  from: bigint;
  to: bigint;
  signal: AbortSignal;
  layoutResolver?: IndexLayoutResolver;
  onProgress?(number: bigint): void;
}) {
  const { store, rpc, from, to, signal } = options;
  if (from < 0n || to < from || to - from >= 10000n)
    throw new Error(
      "Backfill one ordered range of at most 10,000 blocks per invocation."
    );
  const chain = await rpc("eth_chainId", [], 1024);
  if (
    typeof chain !== "string" ||
    !/^0x[\da-f]+$/i.test(chain) ||
    BigInt(chain) !== BigInt(store.config.chainId)
  )
    throw new Error("Indexer chain identity mismatch.");
  if ((await indexBlock(rpc, 0n)).hash !== store.config.genesisHash)
    throw new Error("Indexer genesis identity mismatch.");
  const latest = traceObject(
    await rpc("eth_getBlockByNumber", ["latest", false], 2 * 1024 * 1024)
  );
  if (
    typeof latest.number !== "string" ||
    !/^0x[\da-f]+$/i.test(latest.number) ||
    to + BigInt(store.config.confirmations) > BigInt(latest.number)
  )
    throw new Error(
      "Requested range has not reached the configured confirmation depth."
    );
  await reconcileStorageIndex(store, rpc, signal);
  let next = from;
  store.setJob(from, to, next, "running");
  try {
    for (let number = from; number <= to; number++) {
      next = number;
      signal.throwIfAborted();
      const block = await indexBlock(rpc, number);
      const existing = store.block(number);
      if (existing) {
        if (existing.hash !== block.hash)
          throw new Error(
            "Indexed block changed during backfill. Reconcile and resume."
          );
        store.setJob(from, to, number + 1n, "running");
        continue;
      }
      store.beginBlock(number, block.hash, block.parentHash);
      try {
        let detailed = store.config.details;
        // All transactions are traced: top-level to-address filtering would miss
        // internal writes to opted-in storage owners.
        for (const tx of block.transactions) {
          signal.throwIfAborted();
          const document = await collectStorageTransaction(
            store.config.chainId,
            tx,
            rpc
          );
          if (
            document.block.hash !== block.hash ||
            document.block.number !== number.toString()
          )
            throw new Error(
              "Transaction moved during indexed block collection."
            );
          let journal: StorageJournal | undefined;
          if (store.config.details) {
            try {
              journal = await collectStorageJournal(document, rpc);
            } catch {
              signal.throwIfAborted();
              detailed = false;
            }
            if (journal?.completeness !== "complete") detailed = false;
          }
          store.addTransaction(document, journal);
          if (journal)
            await indexJournalPaths(
              store,
              journal,
              options.layoutResolver,
              signal
            );
        }
        signal.throwIfAborted();
        if ((await indexBlock(rpc, number)).hash !== block.hash)
          throw new Error("Indexed block reorganized during collection.");
        store.finishBlock(number, block.hash, detailed);
      } catch (e) {
        store.abortBlock();
        throw e;
      }
      store.setJob(from, to, number + 1n, "running");
      options.onProgress?.(number);
    }
    if (await reconcileStorageIndex(store, rpc, signal))
      throw new Error(
        "Reorg detected after backfill. Resume the range to repair removed coverage."
      );
    store.setJob(from, to, to + 1n, "complete");
  } catch (e) {
    store.setJob(
      from,
      to,
      next,
      "failed",
      signal.aborted
        ? "Backfill cancelled. Resume this range to continue."
        : "Block collection failed. Coverage excludes the unfinished block; inspect the operator error and resume."
    );
    throw e;
  }
}
