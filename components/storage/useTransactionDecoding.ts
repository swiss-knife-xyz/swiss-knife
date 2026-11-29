"use client";
import { useEffect, useState } from "react";
import type { LayoutArtifact } from "@/lib/storage/model";
import type { StorageJournal } from "@/lib/storage/journal";
import type {
  StoragePrestateWitness,
  StorageTransactionDocument,
} from "@/lib/storage/transaction";
import type { TransactionDecodedSide } from "@/lib/storage/transactionDecode";

export interface TransactionDecoding {
  before?: TransactionDecodedSide;
  after?: TransactionDecodedSide;
  loading: boolean;
  error?: string;
}
export const pendingDecoding: TransactionDecoding = { loading: true };
export const changeKey = (change: { address: string; slot: string }) =>
  `${change.address}:${change.slot}`;

/** Raw rows render immediately. Decode visible rows with shared metadata and at
 * most three workers; an old transaction/page can never publish into a new one. */
export function useTransactionDecoding(
  document: StorageTransactionDocument | undefined,
  journal: StorageJournal | undefined,
  page: number,
  getWitness: (signal: AbortSignal) => Promise<StoragePrestateWitness>
) {
  const [state, setState] = useState<{
    document?: StorageTransactionDocument;
    journal?: StorageJournal;
    page: number;
    rows: Record<string, TransactionDecoding>;
  }>({ page: 0, rows: {} });
  useEffect(() => {
    if (!document) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const rows = document.changes.slice(page * 50, (page + 1) * 50);
    const layouts = new Map<string, Promise<LayoutArtifact>>();
    const run = async () => {
      const [
        { decodeTransactionSide },
        { resolveStorageLayout, discoverStorageNamespaces },
      ] = await Promise.all([
        import("@/lib/storage/transactionDecode"),
        import("@/lib/storage/layout"),
      ]);
      const layoutResolver = (
        address: `0x${string}`,
        runtime: `0x${string}`
      ) => {
        const key = `${address}:${runtime}`;
        let task = layouts.get(key);
        if (!task) {
          task = resolveStorageLayout({
            chainId: document.chainId,
            address,
            runtime,
            signal,
          }).then(async (artifact) => {
            if (
              artifact.scopes.some((s) => s.layout.storage.length) ||
              artifact.notes?.some(
                (n) =>
                  n.startsWith("No standard ERC-7201") ||
                  n.startsWith("Namespace roots come from")
              )
            )
              return artifact;
            try {
              return await discoverStorageNamespaces(artifact, signal);
            } catch {
              signal.throwIfAborted();
              return artifact;
            }
          });
          layouts.set(key, task);
        }
        return task;
      };
      const publish = (key: string, result: TransactionDecoding) => {
        if (!signal.aborted)
          setState((previous) => ({
            document,
            journal,
            page,
            rows: {
              ...(previous.document === document &&
              previous.journal === journal &&
              previous.page === page
                ? previous.rows
                : {}),
              [key]: result,
            },
          }));
      };
      let next = 0;
      async function worker() {
        while (!signal.aborted && next < rows.length) {
          const change = rows[next++];
          let result: TransactionDecoding = { loading: true };
          try {
            let witness: StoragePrestateWitness | undefined;
            const decode = () =>
              Promise.all(
                (["before", "after"] as const).map((side) =>
                  decodeTransactionSide({
                    document: document!,
                    change,
                    side,
                    journal,
                    witness,
                    signal,
                    layoutResolver,
                  })
                )
              );
            let sides = await decode();
            result = { before: sides[0], after: sides[1], loading: true };
            if (sides.some((s) => s.needsWitness)) {
              if (sides.some((s) => s.fields.length))
                publish(changeKey(change), result);
              witness = await getWitness(signal);
              sides = await decode();
            }
            result = { before: sides[0], after: sides[1], loading: false };
          } catch (e) {
            result = {
              ...result,
              loading: false,
              error:
                e instanceof Error
                  ? e.message
                  : "Transaction decoding is unavailable.",
            };
          }
          publish(changeKey(change), result);
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(3, rows.length) }, worker)
      );
    };
    void run().catch(() => {
      if (!signal.aborted)
        setState({
          document,
          journal,
          page,
          rows: Object.fromEntries(
            rows.map((change) => [
              changeKey(change),
              { loading: false, error: "Transaction decoding is unavailable." },
            ])
          ),
        });
    });
    return () => controller.abort();
  }, [document, journal, page, getWitness]);
  return state.document === document &&
    state.journal === journal &&
    state.page === page
    ? state.rows
    : {};
}
