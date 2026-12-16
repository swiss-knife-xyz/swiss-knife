import { fallback, http, custom, HttpRequestError, type Transport } from "viem";
import { getRpcUrlsForChain, chainIdToChain } from "@/data/networks";
import {
  beginCustomRpcRequest,
  settleCustomRpcRequest,
} from "./customChains/failures";

type RpcPolicy = "configured" | "trace";

// Shared across clients and tools in this runtime. Keep the registry and
// saved-chain identity stable as endpoints enter and leave cooldown.
const limitedUntil = new Map<string, number>();

function coolDown(url: string, retryAfter: string | null) {
  const now = Date.now();
  const delay =
    retryAfter && /^\d+$/.test(retryAfter)
      ? Number(retryAfter) * 1000
      : Date.parse(retryAfter ?? "") - now;
  // Concurrent 429s must not shorten an existing cooldown.
  const duration = delay > 0 ? Math.min(delay, 300_000) : 30_000;
  limitedUntil.set(url, Math.max(limitedUntil.get(url) ?? 0, now + duration));
}

function fallbackEndpoint(url: string, timeout?: number) {
  return http(url, {
    timeout,
    onFetchRequest() {
      const until = limitedUntil.get(url);
      if (until === undefined) return;
      if (until > Date.now())
        throw new HttpRequestError({
          url,
          status: 429,
          details: "RPC rate limited",
        });
      limitedUntil.delete(url);
    },
    // Inspect the HTTP status before viem unwraps JSON-RPC error bodies.
    onFetchResponse(response) {
      if (response.status === 429)
        coolDown(url, response.headers.get("Retry-After"));
    },
  });
}

function resolveTransport(
  chainId: number,
  timeout?: number,
  policy: RpcPolicy = "configured"
) {
  const urls = getRpcUrlsForChain(chainId, policy);
  if (!urls.length) throw new Error(`Unsupported RPC chain ${chainId}`);
  // A saved endpoint is exclusive. Keep single-endpoint recovery unchanged.
  if (urls.length === 1) return http(urls[0], { timeout });
  return fallback(
    urls.map((url) => fallbackEndpoint(url, timeout)),
    {
      retryCount: 0,
    }
  );
}

/** Browser requests wait for saved settings, then resolve the current endpoint. */
export function getRpcTransport(
  chainId: number,
  timeout?: number,
  policy: RpcPolicy = "configured"
): Transport {
  if (!chainIdToChain[chainId])
    throw new Error(`Unsupported RPC chain ${chainId}`);
  if (typeof window === "undefined")
    return resolveTransport(chainId, timeout, policy);
  return (parameters) => {
    let key = "";
    let active: ReturnType<Transport> | undefined;
    return custom(
      {
        request: async (args) => {
          const { waitForCustomChains, getSavedCustomChain } = await import(
            "./customChains/store"
          );
          await waitForCustomChains();
          const nextKey = getRpcUrlsForChain(chainId, policy).join("\n");
          if (!active || nextKey !== key) {
            active = resolveTransport(
              chainId,
              timeout,
              policy
            )({ ...parameters, chain: chainIdToChain[chainId] });
            key = nextKey;
          }
          const saved = getSavedCustomChain(chainId);
          const request = saved ? beginCustomRpcRequest() : 0;
          try {
            const result = await active.request(args);
            if (saved && getSavedCustomChain(chainId)?.rpcUrl === saved.rpcUrl)
              settleCustomRpcRequest(chainId, saved.rpcUrl, request);
            return result;
          } catch (error) {
            if (saved && getSavedCustomChain(chainId)?.rpcUrl === saved.rpcUrl)
              settleCustomRpcRequest(chainId, saved.rpcUrl, request, error);
            throw error;
          }
        },
      },
      { retryCount: 0 }
    )(parameters);
  };
}

// Wagmi keeps clients cached by ID; the same transport also follows saved RPC changes.
export const getLiveRpcTransport = getRpcTransport;
