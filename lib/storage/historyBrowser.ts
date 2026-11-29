"use client";
import { getPublicClient } from "@/lib/publicClient";
import { waitForCustomChains } from "@/lib/customChains/store";
import { readJson } from "@/lib/verification/transport";
import type { StorageHistoryCoverage } from "./historyModel";

export async function fetchStorageHistory<T>(
  query: {
    chainId: number;
    address: string;
    kind: "coverage" | "changes" | "preimages" | "evidence";
    slot?: string;
    cursor?: string;
    tx?: string;
    attempts?: string;
  },
  signal: AbortSignal
): Promise<T> {
  const params = new URLSearchParams(
    Object.entries(query)
      .filter(
        (entry): entry is [string, string | number] => entry[1] !== undefined
      )
      .map(([key, value]) => [key, String(value)])
  );
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
  const response = await fetch(`/api/storage/history?${params}`, {
    credentials: "same-origin",
    signal: timeout,
    cache: "no-store",
    redirect: "error",
  });
  const body = (await readJson(
    response.body,
    query.kind === "evidence" ? 20 * 1024 * 1024 : 4 * 1024 * 1024,
    timeout
  )) as Record<string, unknown>;
  if (!response.ok)
    throw new Error(
      typeof body.error === "string"
        ? body.error
        : "Indexed history is unavailable."
    );
  return body as T;
}

/** Match displayed evidence to the selected browser RPC, including same-ID
 * forks. The index server never receives that RPC's URL or credentials. */
export async function verifyIndexedHistory(
  coverage: StorageHistoryCoverage,
  chainId: number,
  address: string,
  blocks: { number: string; hash: string }[],
  signal: AbortSignal
) {
  if (
    coverage.version !== 1 ||
    coverage.chainId !== chainId ||
    coverage.address !== address.toLowerCase() ||
    !Array.isArray(coverage.ranges) ||
    coverage.ranges.length > 100 ||
    blocks.length > 50
  )
    throw new Error("Indexed history identity mismatch.");
  await waitForCustomChains();
  signal.throwIfAborted();
  try {
    const client = getPublicClient(chainId, { timeout: 15000 });
    if ((await client.getChainId()) !== chainId) throw new Error("Wrong chain");
    const checks = new Map<string, string>([["0", coverage.genesisHash]]);
    const latest = coverage.ranges.at(-1);
    if (latest) checks.set(latest.to, latest.endHash);
    for (const block of blocks) checks.set(block.number, block.hash);
    const entries = [...checks];
    for (let start = 0; start < entries.length; start += 6) {
      signal.throwIfAborted();
      await Promise.all(
        entries.slice(start, start + 6).map(async ([number, hash]) => {
          const block = await client.getBlock({ blockNumber: BigInt(number) });
          if (block.hash?.toLowerCase() !== hash.toLowerCase())
            throw new Error("Wrong branch");
        })
      );
    }
    signal.throwIfAborted();
  } catch {
    signal.throwIfAborted();
    throw new Error(
      "The indexed evidence could not be matched to the selected RPC's canonical blocks. Check archive access or choose the matching source; no fallback was attempted."
    );
  }
}
