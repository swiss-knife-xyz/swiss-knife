"use client";
import { getPublicClient } from "@/lib/publicClient";
import { waitForCustomChains } from "@/lib/customChains/store";
import {
  getRuntimeCustomChain,
  alchemyStorageTraceNetworks,
} from "@/data/networks";
import { readJson } from "@/lib/verification/transport";
import { collectStorageJournal } from "./journal";
import {
  collectStorageTransaction,
  collectStoragePrestate,
  type StoragePrestateWitness,
  MAX_STORAGE_TRACE_BYTES,
  type StorageTransactionDocument,
} from "./transaction";
import { validateTransactionWitness } from "./transactionDecode";

export async function fetchStoragePrestate(
  document: StorageTransactionDocument,
  signal: AbortSignal
): Promise<StoragePrestateWitness> {
  await waitForCustomChains();
  signal.throwIfAborted();
  if (
    !getRuntimeCustomChain(document.chainId) &&
    alchemyStorageTraceNetworks[document.chainId]
  ) {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
    const response = await fetch("/api/storage/prestate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      signal: timeout,
      body: JSON.stringify({
        chainId: document.chainId,
        hash: document.transactionHash,
      }),
    });
    const body = (await readJson(response.body, 20 * 1024 * 1024, timeout)) as {
      witness?: StoragePrestateWitness;
      unavailable?: boolean;
      error?: string;
    };
    if (response.ok && body.witness) {
      validateTransactionWitness(document, body.witness);
      return body.witness;
    }
    if (body.unavailable !== true)
      throw new Error(
        body.error ??
          "Transaction prestate is unavailable. Raw changes remain available."
      );
  }
  try {
    const client = getPublicClient(document.chainId, { timeout: 25000 });
    const witness = await collectStoragePrestate(
      document,
      async (method, params, limit) => {
        signal.throwIfAborted();
        const result = await client.request(
          { method, params } as Parameters<typeof client.request>[0],
          { retryCount: 0 }
        );
        signal.throwIfAborted();
        if (JSON.stringify(result).length > limit)
          throw new Error("Prestate exceeds collection limits.");
        return result;
      }
    );
    validateTransactionWitness(document, witness);
    return witness;
  } catch {
    signal.throwIfAborted();
    throw new Error(
      "The selected RPC could not collect exact transaction prestate. Raw changes remain available; check prestateTracer and historical-state support."
    );
  }
}

export async function fetchStorageJournal(
  document: StorageTransactionDocument,
  signal: AbortSignal
) {
  await waitForCustomChains();
  signal.throwIfAborted();
  if (!getRuntimeCustomChain(document.chainId))
    throw new Error(
      "Detailed write evidence requires a saved Geth RPC with custom JavaScript tracing. The hosted provider does not support it."
    );
  const client = getPublicClient(document.chainId, { timeout: 25000 });
  try {
    return await collectStorageJournal(
      document,
      async (method, params, maxBytes) => {
        signal.throwIfAborted();
        const value = await client.request(
          { method, params } as Parameters<typeof client.request>[0],
          { retryCount: 0 }
        );
        signal.throwIfAborted();
        if (JSON.stringify(value).length > maxBytes)
          throw new Error("Detailed evidence exceeds response limit.");
        return value;
      }
    );
  } catch {
    signal.throwIfAborted();
    throw new Error(
      "The saved RPC could not collect detailed write evidence. The committed diff is still available. Use a Geth RPC with JavaScript tracing and the required historical state."
    );
  }
}

/** Saved endpoints are used directly and never retried on the hosted chain. */
export async function fetchStorageTransaction(
  chainId: number,
  hash: string,
  signal: AbortSignal
): Promise<StorageTransactionDocument> {
  if (!/^0x[\da-f]{64}$/i.test(hash))
    throw new Error("Enter a 32-byte transaction hash.");
  await waitForCustomChains();
  signal.throwIfAborted();
  if (!getRuntimeCustomChain(chainId) && alchemyStorageTraceNetworks[chainId]) {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
    const response = await fetch("/api/storage/trace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      signal: timeout,
      body: JSON.stringify({ chainId, hash }),
    });
    const body = (await readJson(
      response.body,
      MAX_STORAGE_TRACE_BYTES,
      timeout
    )) as Record<string, unknown>;
    if (response.ok) {
      // The same-origin route constructs this allowlisted document. Bind its
      // identity to this request before allowing it into the UI.
      if (
        body.version !== 1 ||
        body.source !== "geth-prestate-diff" ||
        body.chainId !== chainId ||
        typeof body.transactionHash !== "string" ||
        body.transactionHash.toLowerCase() !== hash.toLowerCase()
      )
        throw new Error("Storage trace identity mismatch.");
      return body as unknown as StorageTransactionDocument;
    }
    if (body.unavailable !== true)
      throw new Error(
        typeof body.error === "string"
          ? body.error
          : "Storage tracing is unavailable."
      );
  }
  const client = getPublicClient(chainId, { timeout: 25000 });
  try {
    return await collectStorageTransaction(
      chainId,
      hash,
      async (method, params) => {
        signal.throwIfAborted();
        const value = await client.request(
          { method, params } as Parameters<typeof client.request>[0],
          { retryCount: 0 }
        );
        signal.throwIfAborted();
        // viem parses direct responses; enforce the same output ceiling before
        // normalizing, without echoing provider diagnostics or endpoint URLs.
        if (JSON.stringify(value).length > MAX_STORAGE_TRACE_BYTES)
          throw new Error("Trace too large");
        return value;
      }
    );
  } catch {
    signal.throwIfAborted();
    throw new Error(
      "The selected RPC could not supply a committed storage diff. It needs debug_traceTransaction with prestateTracer diffMode and the transaction's historical state."
    );
  }
}
