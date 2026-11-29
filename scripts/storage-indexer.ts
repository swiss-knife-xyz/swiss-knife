import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { StorageIndexStore } from "../lib/storage/indexStore";
import {
  backfillStorageIndex,
  indexBlock,
  sourcifyIndexResolver,
  indexJournalPaths,
  reconcileStorageIndex,
  type IndexLayoutResolver,
} from "../lib/storage/indexer";
import { createIndexRpc } from "../lib/storage/indexTransport";
import { parseStorageLayout } from "../lib/storage/schema";
import { uint256, type LayoutArtifact } from "../lib/storage/model";

const { values } = parseArgs({
  options: {
    db: { type: "string" },
    chain: { type: "string" },
    address: { type: "string", multiple: true },
    from: { type: "string" },
    to: { type: "string" },
    confirmations: { type: "string", default: "12" },
    label: { type: "string", default: "Operator Geth" },
    "rpc-env": { type: "string", default: "STORAGE_INDEX_RPC_URL" },
    "no-details": { type: "boolean", default: false },
    "no-layouts": { type: "boolean", default: false },
    layouts: { type: "string" },
    relabel: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});
if (values.help) {
  console.log(
    "storage-indexer --db <sqlite-file> --chain <id> --address <owner> [--address <owner>...] --from <block> --to <block> [--confirmations 12] [--label 'Operator Geth'] [--rpc-env STORAGE_INDEX_RPC_URL] [--no-details] [--no-layouts] [--layouts <artifact-array.json>]"
  );
  process.exit(0);
}
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
async function main() {
  let store: StorageIndexStore | undefined;
  const rpcEnv = values["rpc-env"] ?? "STORAGE_INDEX_RPC_URL";
  try {
    if (
      !values.db ||
      !values.chain ||
      !values.address?.length ||
      values.from === undefined ||
      values.to === undefined ||
      !/^[A-Z][A-Z0-9_]*$/.test(rpcEnv)
    )
      throw new Error(
        "Required: --db, --chain, --address, --from and --to. Use --help for options."
      );
    const endpoint = process.env[rpcEnv];
    if (!endpoint)
      throw new Error(
        "Configure the named operator RPC environment variable first. RPC URLs are not accepted as command arguments."
      );
    const chainId = Number(values.chain);
    if (!Number.isSafeInteger(chainId) || chainId <= 0)
      throw new Error("Invalid chain ID.");
    const rpc = createIndexRpc(endpoint, controller.signal);
    const path = resolve(values.db);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    store = new StorageIndexStore(path, {
      version: 1,
      chainId,
      genesisHash: (await indexBlock(rpc, 0n)).hash,
      sourceId: createHash("sha256").update(endpoint).digest("hex"),
      sourceLabel: values.label ?? "Operator Geth",
      addresses: values.address,
      confirmations: uint256(values.confirmations ?? "12").toString(),
      details: !values["no-details"],
    });
    const imported: LayoutArtifact[] = values.layouts
      ? (() => {
          if (statSync(values.layouts!).size > 4 * 1024 * 1024)
            throw new Error("Layout artifact import exceeds 4 MiB.");
          const data = JSON.parse(readFileSync(values.layouts!, "utf8"));
          if (!Array.isArray(data) || data.length > 64)
            throw new Error(
              "Expected an array of at most 64 versioned layout artifacts."
            );
          return data.map((artifact) => {
            if (
              artifact.version !== 1 ||
              artifact.chainId !== chainId ||
              !/^0x[\da-f]{40}$/i.test(artifact.address) ||
              !/^0x(?:[\da-f]{2})+$/i.test(artifact.runtimeBytecode) ||
              !Array.isArray(artifact.scopes) ||
              artifact.scopes.length > 65
            )
              throw new Error("Invalid imported layout identity.");
            return {
              ...artifact,
              address: artifact.address.toLowerCase(),
              runtimeBytecode: artifact.runtimeBytecode.toLowerCase(),
              runtimeMatch: "manual",
              scopes: artifact.scopes.map(
                (scope: {
                  id: string;
                  label: string;
                  root: string;
                  layout: unknown;
                }) => ({
                  id: String(scope.id).slice(0, 256),
                  label: String(scope.label).slice(0, 256),
                  root: uint256(scope.root).toString(),
                  layout: parseStorageLayout(scope.layout),
                  provenance: "manual",
                })
              ),
              warnings: ["Operator-imported layout interpretation."],
            };
          });
        })()
      : [];
    for (const artifact of imported) store.cacheLayout(artifact);
    const publicResolver = sourcifyIndexResolver(chainId);
    const resolver: IndexLayoutResolver | undefined = values["no-layouts"]
      ? undefined
      : async (frame, signal) =>
          imported.find(
            (a) =>
              a.address === frame.code && a.runtimeBytecode === frame.runtime
          ) ?? publicResolver(frame, signal);
    const start = performance.now();
    await backfillStorageIndex({
      store,
      rpc,
      from: uint256(values.from),
      to: uint256(values.to),
      signal: controller.signal,
      layoutResolver: resolver,
      onProgress: (number) => console.log(`Indexed canonical block ${number}`),
    });
    if (values.relabel) {
      const current = store;
      await current.rebuildPaths(
        uint256(values.from),
        uint256(values.to),
        async (evidence) => {
          controller.signal.throwIfAborted();
          if (evidence.journal)
            await indexJournalPaths(
              current,
              evidence.journal,
              resolver,
              controller.signal
            );
        }
      );
      if (await reconcileStorageIndex(current, rpc, controller.signal))
        throw new Error(
          "Reorg found after relabeling. Resume backfill to repair coverage."
        );
    }
    const coverage = store.coverage(values.address[0]);
    store.close();
    store = undefined;
    const databaseBytes = [path, `${path}-wal`, `${path}-shm`].reduce(
      (total, file) => {
        try {
          return total + statSync(file).size;
        } catch {
          return total;
        }
      },
      0
    );
    console.log(
      JSON.stringify({
        status: "complete",
        chainId,
        elapsedMs: Math.round(performance.now() - start),
        databaseBytes,
        coverage,
      })
    );
  } catch (e) {
    console.error(e instanceof Error ? e.message : "Indexer failed.");
    process.exitCode = 1;
  } finally {
    store?.close();
  }
}
void main();
