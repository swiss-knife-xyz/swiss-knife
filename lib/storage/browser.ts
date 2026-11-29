"use client";

import { getPublicClient } from "@/lib/publicClient";
import { waitForCustomChains } from "@/lib/customChains/store";
import { StorageReadSession, type StorageRpc } from "./reader";
import { StorageError, slotHex } from "./model";
import type { Hex } from "viem";

/** Hash selectors are preferred. Only format rejection enables number selectors;
 * archive errors, connectivity failures and saved-RPC failures never change endpoints. */
export function rejectsHashSelector(error: unknown): boolean {
  let current = error;
  for (
    let depth = 0;
    depth < 8 && current && typeof current === "object";
    depth++
  ) {
    const e = current as { code?: number; message?: string; cause?: unknown };
    if (
      e.code === -32602 ||
      /cannot unmarshal object|expected (?:a )?(?:string|block number)|block (?:parameter|argument).*must be.*string/i.test(
        e.message ?? ""
      )
    )
      return true;
    current = e.cause;
  }
  return false;
}
export async function createBrowserStorageSession(options: {
  chainId: number;
  address: string;
  blockNumber?: bigint;
  endpoint: string;
  signal: AbortSignal;
}) {
  await waitForCustomChains();
  options.signal.throwIfAborted();
  let client: ReturnType<typeof getPublicClient>;
  try {
    client = getPublicClient(options.chainId, { timeout: 15000 });
  } catch {
    throw new StorageError(
      "RPC_FAILURE",
      "The selected network is unavailable. Configure its RPC or select another network."
    );
  }
  const request = async (
    method: string,
    params: unknown[]
  ): Promise<unknown> => {
    options.signal.throwIfAborted();
    const value = await client.request({ method, params } as Parameters<
      typeof client.request
    >[0]);
    options.signal.throwIfAborted();
    return value;
  };
  const hashSupport = new Map<string, boolean>();
  async function safe<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      options.signal.throwIfAborted();
      if (error instanceof StorageError) throw error;
      // viem diagnostics can include endpoint paths/query credentials. The shared
      // transport already records saved-RPC recovery; never render raw RPC errors.
      throw new StorageError(
        "RPC_FAILURE",
        "The selected RPC could not read this snapshot. Check its connection, method support and historical-state availability."
      );
    }
  }
  async function state(
    method: string,
    args: unknown[],
    block: { number: bigint; hash: Hex }
  ): Promise<Hex> {
    const known = hashSupport.get(method);
    if (known !== false) {
      try {
        const result = await request(method, [
          ...args,
          { blockHash: block.hash, requireCanonical: true },
        ]);
        hashSupport.set(method, true);
        return result as Hex;
      } catch (error) {
        if (known === true || !rejectsHashSelector(error)) throw error;
        hashSupport.set(method, false);
      }
    }
    // Every action checks the canonical hash again before committing UI results.
    return (await request(method, [
      ...args,
      `0x${block.number.toString(16)}`,
    ])) as Hex;
  }
  const rpc: StorageRpc = {
    chainId: () =>
      safe(async () =>
        Number(BigInt((await request("eth_chainId", [])) as string))
      ),
    block: (number) =>
      safe(async () => {
        const block = (await request("eth_getBlockByNumber", [
          number === undefined ? "latest" : `0x${number.toString(16)}`,
          false,
        ])) as { number?: string; hash?: Hex } | null;
        if (!block?.number || !block.hash)
          throw new StorageError(
            "INVALID_VALUE",
            "The target block is unavailable."
          );
        return { number: BigInt(block.number), hash: block.hash };
      }),
    word: (address, slot, block) =>
      safe(() =>
        state("eth_getStorageAt", [address, slotHex(BigInt(slot))], block)
      ),
    code: (address, block) =>
      safe(() => state("eth_getCode", [address], block)),
    call: (address, data, block) =>
      safe(() => state("eth_call", [{ to: address, data }], block)),
  };
  return StorageReadSession.create({ ...options, rpc });
}
