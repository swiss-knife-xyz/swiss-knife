// Operator-only transport. The URL comes from explicit CLI environment config,
// never from an HTTP request or the browser's saved-chain namespace.
import { readJson } from "@/lib/verification/transport";
import { traceObject, type StorageTraceRpc } from "./transaction";
const METHODS = new Set([
  "eth_chainId",
  "eth_getBlockByNumber",
  "eth_getTransactionReceipt",
  "debug_traceTransaction",
]);
export function createIndexRpc(
  endpoint: string,
  signal: AbortSignal
): StorageTraceRpc {
  const url = new URL(endpoint);
  if (!["http:", "https:"].includes(url.protocol) || url.hash)
    throw new Error("Indexer requires an HTTP(S) operator endpoint.");
  return async (method, params, maxBytes) => {
    if (!METHODS.has(method) || maxBytes > 8 * 1024 * 1024)
      throw new Error("Unsupported indexer RPC operation.");
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: timeout,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error("RPC failed");
      }
      const payload = traceObject(
        await readJson(response.body, maxBytes, timeout)
      );
      if (payload.error || !("result" in payload))
        throw new Error("RPC failed");
      return payload.result;
    } catch {
      signal.throwIfAborted();
      throw new Error(
        `Operator RPC could not complete ${method}. Check archive/tracing support, credentials and provider limits. Endpoint diagnostics are omitted.`
      );
    }
  };
}
