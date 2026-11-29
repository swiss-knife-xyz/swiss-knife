// Fixed local/operator DB reader. No network access or write methods in this API.
import { existsSync } from "node:fs";
import { StorageIndexStore } from "./indexStore";
export function createStorageHistoryHandler(
  deps: { path?: () => string | undefined } = {}
) {
  return async (request: Request) => {
    const headers = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    };
    const reply = (value: unknown, status = 200) =>
      Response.json(value, { status, headers });
    const url = new URL(request.url);
    const allowed = new Set([
      "kind",
      "chainId",
      "address",
      "slot",
      "cursor",
      "tx",
      "attempts",
    ]);
    if (
      request.method !== "GET" ||
      url.search.length > 4096 ||
      [...url.searchParams.keys()].some(
        (key) => !allowed.has(key) || url.searchParams.getAll(key).length !== 1
      )
    )
      return reply({ error: "Invalid history request." }, 400);
    const chain = url.searchParams.get("chainId") ?? "",
      address = (url.searchParams.get("address") ?? "").toLowerCase();
    const kind = url.searchParams.get("kind") ?? "coverage";
    if (
      !/^[1-9]\d{0,15}$/.test(chain) ||
      !Number.isSafeInteger(Number(chain)) ||
      !/^0x[\da-f]{40}$/.test(address) ||
      !["coverage", "changes", "keys", "preimages", "evidence"].includes(kind)
    )
      return reply({ error: "Invalid history identity." }, 400);
    const path = (deps.path ?? (() => process.env.STORAGE_HISTORY_DB))();
    if (!path || !existsSync(path))
      return reply(
        {
          unavailable: true,
          error: "No storage history index is configured on this instance.",
        },
        503
      );
    let store: StorageIndexStore | undefined;
    try {
      store = new StorageIndexStore(path, undefined, true);
      if (store.config.chainId !== Number(chain) || !store.owns(address))
        return reply(
          {
            unavailable: true,
            error:
              "This network/storage owner is outside the configured index.",
          },
          404
        );
      const current = store;
      return current.readSnapshot(() => {
        const slot = (
          url.searchParams.get("slot") ?? ""
        ).toLowerCase() as `0x${string}`;
        const tx = (
          url.searchParams.get("tx") ?? ""
        ).toLowerCase() as `0x${string}`;
        if (
          (kind === "changes" && !/^0x[\da-f]{64}$/.test(slot)) ||
          (kind === "evidence" && !/^0x[\da-f]{64}$/.test(tx)) ||
          (url.searchParams.has("attempts") &&
            !["0", "1"].includes(url.searchParams.get("attempts")!))
        )
          return reply({ error: "Invalid history query." }, 400);
        const cursor = url.searchParams.get("cursor") ?? undefined;
        if (kind === "changes")
          return reply(current.changes(address, slot, cursor));
        if (kind === "keys")
          return reply(
            current.keys(
              address,
              cursor,
              url.searchParams.get("attempts") === "1"
            )
          );
        if (kind === "evidence")
          return reply({
            coverage: current.coverage(address),
            ...current.evidence(address, tx),
          });
        if (kind === "preimages")
          return reply(
            current.preimages(
              address,
              cursor,
              url.searchParams.get("attempts") === "1"
            )
          );
        return reply(current.coverage(address));
      });
    } catch (e) {
      if (
        e instanceof Error &&
        e.message === "History changed during paging. Refresh the results."
      )
        return reply({ error: e.message }, 409);
      return reply(
        {
          error:
            "Storage history is unavailable or the cursor/query is invalid. Refresh and retry.",
        },
        400
      );
    } finally {
      store?.close();
    }
  };
}
