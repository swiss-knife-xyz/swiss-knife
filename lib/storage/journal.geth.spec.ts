import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  statSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import solc from "solc";
import { Interface } from "ethers";
import {
  collectStorageTransaction,
  collectStoragePrestate,
} from "./transaction";
import { decodeTransactionSide } from "./transactionDecode";
import { collectStorageJournal } from "./journal";
import { slotHex } from "./model";
import { parseStorageLayout } from "./schema";
import { recoverObservedStoragePaths } from "./preimages";
import { StorageIndexStore } from "./indexStore";
import { backfillStorageIndex } from "./indexer";
import type { LayoutArtifact } from "./model";
const exec = promisify(execFile);

/** Explicit integration gate; ordinary unit runs do not start Docker. */
describe.skipIf(process.env.STORAGE_GETH_TEST !== "1")(
  "ordered evidence on an isolated real Geth EVM",
  () => {
    const container = `ethsh-storage-test-${process.pid}-${Date.now()}`;
    let endpoint: string, sender: string, address: string, iface: Interface;
    let artifacts: Record<
      string,
      {
        abi: ConstructorParameters<typeof Interface>[0];
        evm: { bytecode: { object: string } };
        storageLayout: unknown;
      }
    >;
    let started = false;
    async function rpc(method: string, params: unknown[]) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(25000),
      });
      const body = await response.json();
      if (body.error) throw new Error(body.error.message);
      return body.result;
    }
    async function send(data: string, target?: string) {
      const hash = await rpc("eth_sendTransaction", [
        {
          from: sender,
          data,
          gas: "0x989680",
          ...(target ? { to: target } : {}),
        },
      ]);
      for (let i = 0; i < 200; i++) {
        const receipt = await rpc("eth_getTransactionReceipt", [hash]).catch(
          (error) => {
            if (
              error instanceof Error &&
              /transaction indexing is in progress/i.test(error.message)
            )
              return null;
            throw error;
          }
        );
        if (receipt) return receipt;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error("Geth fixture receipt timed out");
    }
    async function run(name: string, args: unknown[] = []) {
      const receipt = await send(iface.encodeFunctionData(name, args), address);
      const document = await collectStorageTransaction(
        1337,
        receipt.transactionHash,
        rpc
      );
      return { document, journal: await collectStorageJournal(document, rpc) };
    }
    beforeAll(async () => {
      await exec("docker", [
        "run",
        "--rm",
        "-d",
        "--name",
        container,
        "-p",
        "127.0.0.1::8545",
        "ethereum/client-go:v1.16.7",
        "--dev",
        "--http",
        "--http.addr",
        "0.0.0.0",
        "--http.api",
        "eth,net,web3,debug",
        "--http.vhosts",
        "localhost,127.0.0.1",
        "--ipcdisable",
        "--verbosity",
        "0",
      ]);
      started = true;
      let port: string | undefined;
      for (let attempt = 0; attempt < 100; attempt++) {
        port = /127\.0\.0\.1:(\d+)/.exec(
          (await exec("docker", ["port", container, "8545"])).stdout
        )?.[1];
        if (port) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!port)
        throw new Error("Geth fixture did not publish its loopback port.");
      endpoint = `http://127.0.0.1:${port}`;
      for (let i = 0; ; i++) {
        try {
          [sender] = await rpc("eth_accounts", []);
          break;
        } catch (e) {
          if (i > 100) throw e;
          await new Promise((r) => setTimeout(r, 50));
        }
      }
      const output = JSON.parse(
        solc.compile(
          JSON.stringify({
            language: "Solidity",
            sources: {
              "Fixture.sol": {
                content: readFileSync(
                  new URL("./fixtures/InspectorFixture.sol", import.meta.url),
                  "utf8"
                ),
              },
            },
            settings: {
              evmVersion: "cancun",
              outputSelection: {
                "*": { "*": ["abi", "evm.bytecode.object", "storageLayout"] },
              },
            },
          })
        )
      );
      expect(
        output.errors?.filter(
          (e: { severity: string }) => e.severity === "error"
        ) ?? []
      ).toEqual([]);
      artifacts = output.contracts["Fixture.sol"];
      iface = new Interface(artifacts.JournalFixture.abi);
      address = (
        await send(`0x${artifacts.JournalFixture.evm.bytecode.object}`)
      ).contractAddress;
    }, 60000);
    afterAll(async () => {
      if (started) await exec("docker", ["stop", "-t", "1", container]);
    });
    it("retains ordered no-op/restored persistent writes separately from transient writes", async () => {
      const { document, journal } = await run("sequence");
      expect(document.changes).toHaveLength(0);
      expect(journal.completeness).toBe("complete");
      expect(
        journal.writes
          .filter((w) => w.space === "persistent")
          .map((w) => w.after)
      ).toEqual([slotHex(8n), slotHex(8n), slotHex(7n)]);
      expect(journal.writes[1].noOp).toBe(true);
      expect(journal.writes[0].restored).toBe(true);
      expect(
        journal.writes.filter((w) => w.space === "transient")
      ).toHaveLength(2);
    });
    it("propagates rollback through caught children and failed ancestors", async () => {
      const caught = await run("caught");
      expect(caught.document.changes[0].after).toBe(slotHex(9n));
      expect(caught.journal.writes.map((w) => w.outcome)).toEqual([
        "retained",
        "rolled-back",
        "retained",
      ]);
      expect(caught.journal.completeness).toBe("complete");
      const failed = await run("failRoot");
      expect(failed.document.status).toBe("reverted");
      expect(failed.document.changes).toHaveLength(0);
      expect(
        failed.journal.writes.every((w) => w.outcome === "rolled-back")
      ).toBe(true);
    });
    it("keeps faulted child writes rolled back while retaining the successful parent diff", async () => {
      const { document, journal } = await run("caughtFault");
      const child = journal.writes.find((w) => w.after === slotHex(44n));
      expect(child?.outcome).toBe("rolled-back");
      expect(journal.frames[child!.frame].error).toBe(true);
      expect(document.changes.find((c) => c.slot === slotHex(0n))?.after).toBe(
        slotHex(10n)
      );
    });
    it("labels SELFDESTRUCT lifecycle evidence partial under the real client's fork rules", async () => {
      const mortal = (
        await send(`0x${artifacts.JournalMortalFixture.evm.bytecode.object}`)
      ).contractAddress;
      const data = new Interface(
        artifacts.JournalMortalFixture.abi
      ).encodeFunctionData("destroy");
      const receipt = await send(data, mortal);
      const document = await collectStorageTransaction(
        1337,
        receipt.transactionHash,
        rpc
      );
      const journal = await collectStorageJournal(document, rpc);
      expect(journal.completeness).toBe("partial");
      expect(
        journal.writes.some(
          (w) => w.address === mortal.toLowerCase() && w.after === slotHex(9n)
        )
      ).toBe(true);
      expect(document.status).toBe("success");
    });
    it("captures nested mapping hashes with their verified preimages", async () => {
      const result = await run("nested", [sender, 123]);
      expect(result.journal.completeness).toBe("complete");
      const write = result.journal.writes.find(
        (w) => w.space === "persistent"
      )!;
      const leaf = result.journal.hashes.find((h) => h.hash === write.slot)!;
      const paths = await recoverObservedStoragePaths(
        {
          id: "root",
          label: "Root",
          root: "0",
          provenance: "compiler",
          layout: parseStorageLayout(artifacts.JournalFixture.storageLayout),
        },
        result.journal,
        address
      );
      expect(
        paths.some(
          (p) =>
            p.location.label.toLowerCase() ===
              `ledger[${sender.toLowerCase()}][17]` &&
            slotHex(p.location.slot) === write.slot
        )
      ).toBe(true);
      expect(
        leaf.input.endsWith(
          result.journal.hashes
            .find((h) => h.input.endsWith(slotHex(1n).slice(2)))!
            .hash.slice(2)
        )
      ).toBe(true);
    });
    it("attributes delegate writes to storage owner and executed code independently", async () => {
      const code = (await send(`0x${artifacts.StorageV2.evm.bytecode.object}`))
        .contractAddress;
      const result = await run("delegated", [code]);
      const write = result.journal.writes.find(
        (w) => w.after === slotHex(93n)
      )!;
      expect(write.address).toBe(address.toLowerCase());
      expect(result.journal.frames[write.frame]).toMatchObject({
        type: "DELEGATECALL",
        code: code.toLowerCase(),
        storage: address.toLowerCase(),
      });
      expect(
        result.journal.frames[write.frame].runtime?.length
      ).toBeGreaterThan(2);
    });
    it("captures successful and reverted creation frames", async () => {
      const success = await run("create", [false]);
      expect(
        success.journal.frames.some((f) => f.type === "CREATE" && !f.rolledBack)
      ).toBe(true);
      const failed = await run("create", [true]);
      expect(
        failed.journal.frames.some((f) => f.type === "CREATE" && f.rolledBack)
      ).toBe(true);
      expect(failed.document.changes).toHaveLength(0);
      const create2 = await run("create2Child", [slotHex(1n)]);
      expect(
        create2.journal.frames.some(
          (f) => f.type === "CREATE2" && !f.rolledBack
        )
      ).toBe(true);
    });
    it("attributes CALLCODE to caller storage and the specified code", async () => {
      const code = (await send(`0x${artifacts.StorageV2.evm.bytecode.object}`))
        .contractAddress;
      const result = await run("callcoded", [code]);
      const write = result.journal.writes.find(
        (w) => w.after === slotHex(94n)
      )!;
      expect(result.journal.frames[write.frame]).toMatchObject({
        type: "CALLCODE",
        code: code.toLowerCase(),
        storage: address.toLowerCase(),
      });
    });
    it("preserves both executed implementations during an intra-transaction upgrade", async () => {
      const batch = (
        await send(`0x${artifacts.UpgradeBatchFixture.evm.bytecode.object}`)
      ).contractAddress;
      const receipt = await send(
        new Interface(artifacts.UpgradeBatchFixture.abi).encodeFunctionData(
          "run"
        ),
        batch
      );
      const document = await collectStorageTransaction(
        1337,
        receipt.transactionHash,
        rpc
      );
      const journal = await collectStorageJournal(document, rpc);
      const delegated = journal.frames.filter((f) => f.type === "DELEGATECALL");
      expect(new Set(delegated.map((f) => f.code)).size).toBe(2);
      expect(new Set(delegated.map((f) => f.storage)).size).toBe(1);
      expect(new Set(delegated.map((f) => f.runtime)).size).toBe(2);
      expect(journal.completeness).toBe("complete");
    });
    it("returns bounded partial details while retaining the complete final diff for a large write workload", async () => {
      const started = performance.now();
      const result = await run("manyWrites", [8200]);
      expect(
        result.document.changes.find((c) => c.slot === slotHex(2n))?.after
      ).toBe(slotHex(8199n));
      expect(result.journal.writes).toHaveLength(8192);
      expect(result.journal.completeness).toBe("partial");
      const bytes = JSON.stringify(result.journal).length;
      expect(bytes).toBeLessThan(4 * 1024 * 1024);
      console.info(
        JSON.stringify({
          fixture: "8200 persistent writes",
          elapsedMs: Math.round(performance.now() - started),
          collected: result.journal.writes.length,
          bytes,
          steps: result.journal.steps,
        })
      );
    }, 30000);
    it("decodes the distinct before/after implementation layouts at an exact upgrade transaction boundary", async () => {
      const batch = (
        await send(`0x${artifacts.UpgradeBatchFixture.evm.bytecode.object}`)
      ).contractAddress;
      const batchInterface = new Interface(artifacts.UpgradeBatchFixture.abi);
      async function field(name: string) {
        return String(
          batchInterface.decodeFunctionResult(
            name,
            await rpc("eth_call", [
              { to: batch, data: batchInterface.encodeFunctionData(name) },
              "latest",
            ])
          )[0]
        ).toLowerCase();
      }
      const proxy = await field("proxy"),
        first = await field("first"),
        second = await field("second");
      const receipt = await send(
        batchInterface.encodeFunctionData("run"),
        batch
      );
      const document = await collectStorageTransaction(
        1337,
        receipt.transactionHash,
        rpc
      );
      const witness = await collectStoragePrestate(document, rpc);
      const journal = await collectStorageJournal(document, rpc);
      const change = document.changes.find(
        (c) => c.address === proxy && c.slot === slotHex(0n)
      )!;
      const contracts: Record<string, string> = {
        [proxy]: "FixtureProxy",
        [first]: "StorageV1",
        [second]: "StorageV2",
      };
      const layoutResolver = async (
        address: `0x${string}`,
        runtime: `0x${string}`
      ): Promise<LayoutArtifact> => ({
        version: 1,
        chainId: 1337,
        address,
        runtimeMatch: "exact_match",
        runtimeBytecode: runtime,
        name: contracts[address],
        warnings: [],
        scopes: [
          {
            id: "root",
            label: "Root",
            root: "0",
            provenance: "compiler",
            layout: parseStorageLayout(
              artifacts[contracts[address]].storageLayout
            ),
          },
        ],
      });
      const before = await decodeTransactionSide({
        document,
        witness,
        journal,
        change,
        side: "before",
        signal: new AbortController().signal,
        layoutResolver,
      });
      const after = await decodeTransactionSide({
        document,
        witness,
        journal,
        change,
        side: "after",
        signal: new AbortController().signal,
        layoutResolver,
      });
      expect(before.contexts.at(-1)?.address).toBe(first);
      expect(before.fields.map((f) => [f.label, f.value?.value])).toEqual([
        ["left", "0"],
        ["right", "0"],
      ]);
      expect(after.contexts.at(-1)?.address).toBe(second);
      expect(after.fields.map((f) => [f.label, f.value?.value])).toEqual([
        ["wide", "33"],
      ]);
      expect(
        await rpc("eth_getStorageAt", [
          proxy,
          slotHex(0n),
          `0x${(BigInt(receipt.blockNumber) - 1n).toString(16)}`,
        ])
      ).toBe(change.before);
      expect(
        await rpc("eth_getStorageAt", [proxy, slotHex(0n), receipt.blockNumber])
      ).toBe(change.after);
    });
    it("backfills actual internal writes, persists typed keys across restart and runs the operator CLI", async () => {
      const dir = mkdtempSync(join(tmpdir(), "ethsh-geth-index-"));
      let store: StorageIndexStore | undefined;
      try {
        const relay = (
          await send(`0x${artifacts.JournalFixture.evm.bytecode.object}`)
        ).contractAddress;
        const first = await send(
          iface.encodeFunctionData("relay", [address, sender, 321]),
          relay
        );
        const last = await send(
          iface.encodeFunctionData("relay", [address, sender, 654]),
          relay
        );
        const runtime = await rpc("eth_getCode", [address, "latest"]);
        const artifact: LayoutArtifact = {
          version: 1,
          chainId: 1337,
          address: address.toLowerCase(),
          runtimeMatch: "exact_match",
          runtimeBytecode: runtime,
          name: "JournalFixture",
          warnings: [],
          scopes: [
            {
              id: "root",
              label: "Root",
              root: "0",
              provenance: "compiler",
              layout: parseStorageLayout(
                artifacts.JournalFixture.storageLayout
              ),
            },
          ],
        };
        const path = join(dir, "index.sqlite");
        store = new StorageIndexStore(path, {
          version: 1,
          chainId: 1337,
          genesisHash: (await rpc("eth_getBlockByNumber", ["0x0", false])).hash,
          sourceId: "a".repeat(64),
          sourceLabel: "Geth fixture",
          addresses: [address],
          confirmations: "0",
          details: true,
        });
        const started = performance.now();
        await backfillStorageIndex({
          store,
          rpc,
          from: BigInt(first.blockNumber),
          to: BigInt(last.blockNumber),
          signal: new AbortController().signal,
          layoutResolver: async (frame) =>
            frame.code === address.toLowerCase() && frame.runtime === runtime
              ? artifact
              : undefined,
        });
        const elapsedMs = Math.round(performance.now() - started);
        const keys = store.keys(address).items;
        const leaf = keys.find(
          (key) =>
            key.label.toLowerCase() === `ledger[${sender.toLowerCase()}][17]`
        )!;
        expect(leaf).toBeDefined();
        const queryStart = performance.now();
        expect(
          store.changes(address, leaf.slot).items.map((row) => row.after)
        ).toEqual([slotHex(654n), slotHex(321n)]);
        const queryMs = performance.now() - queryStart;
        expect(store.coverage(address)).toMatchObject({
          blocks: "2",
          detailedBlocks: "2",
        });
        store.close();
        store = new StorageIndexStore(path, undefined, true);
        expect(
          store
            .evidence(address, last.transactionHash)
            .journal?.frames.some(
              (frame) => frame.storage === address.toLowerCase()
            )
        ).toBe(true);
        console.info(
          JSON.stringify({
            fixture: "two internally-written blocks",
            elapsedMs,
            queryMs: Math.round(queryMs * 100) / 100,
            databaseBytes: statSync(path).size,
            keys: keys.length,
          })
        );
        store.close();
        store = undefined;
        const layouts = join(dir, "layouts.json");
        writeFileSync(layouts, JSON.stringify([artifact]));
        const command = [
          "storage:index",
          "--db",
          join(dir, "cli.sqlite"),
          "--chain",
          "1337",
          "--address",
          address,
          "--from",
          BigInt(first.blockNumber).toString(),
          "--to",
          BigInt(last.blockNumber).toString(),
          "--confirmations",
          "0",
          "--layouts",
          layouts,
        ];
        const { stdout } = await exec("pnpm", command, {
          env: { ...process.env, STORAGE_INDEX_RPC_URL: endpoint },
          timeout: 30000,
        });
        expect(stdout).toContain('"status":"complete"');
        store = new StorageIndexStore(join(dir, "cli.sqlite"), undefined, true);
        expect(
          store.keys(address).items.some((row) => row.label.endsWith("[17]"))
        ).toBe(true);
        store.close();
        store = undefined;
        const corrected = structuredClone(artifact);
        corrected.scopes[0].layout.storage.find(
          (declaration) => declaration.label === "ledger"
        )!.label = "correctedLedger";
        writeFileSync(layouts, JSON.stringify([corrected]));
        await exec("pnpm", [...command, "--relabel"], {
          env: { ...process.env, STORAGE_INDEX_RPC_URL: endpoint },
          timeout: 30000,
        });
        store = new StorageIndexStore(join(dir, "cli.sqlite"), undefined, true);
        expect(
          store
            .keys(address)
            .items.some((row) => row.label.startsWith("correctedLedger"))
        ).toBe(true);
        store.close();
        store = undefined;
        // This node belongs exclusively to this test. Rewind its canonical head
        // and mine a replacement, proving rollback against a real client as well
        // as deterministic unit providers.
        await rpc("debug_setHead", [first.blockNumber]);
        const replacement = await send(
          iface.encodeFunctionData("relay", [address, sender, 987]),
          relay
        );
        expect(replacement.blockNumber).toBe(last.blockNumber);
        expect(replacement.blockHash).not.toBe(last.blockHash);
        await exec("pnpm", command, {
          env: { ...process.env, STORAGE_INDEX_RPC_URL: endpoint },
          timeout: 30000,
        });
        store = new StorageIndexStore(join(dir, "cli.sqlite"), undefined, true);
        expect(store.changes(address, leaf.slot).items[0].after).toBe(
          slotHex(987n)
        );
        expect(() => store!.evidence(address, last.transactionHash)).toThrow(
          /No indexed/
        );
      } finally {
        store?.close();
        rmSync(dir, { recursive: true, force: true });
      }
    }, 30000);
  }
);
