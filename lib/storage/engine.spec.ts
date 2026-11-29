import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { readFileSync } from "node:fs";
import solc from "solc";
import { Interface } from "ethers";
import type { Hex } from "viem";
import { childLocation, resolveLocation, rootLocation } from "./access";
import { decodeStorageValue } from "./decode";
import { parseStorageLayout } from "./schema";
import { slotHex, type PathStep, type StorageLayout } from "./model";
import { StorageReadSession } from "./reader";
import { resolveStorageCode } from "./proxy";
import { compareStorageLocation } from "./compare";
import { collectStorageTransaction } from "./transaction";
import {
  namespaceCompilerInput,
  namespaceDeclarations,
  namespaceScopes,
} from "./namespaces";
import type { StorageCompilerInput, StorageCompilerOutput } from "./compiler";

describe("storage engine against an independently executed Solidity fixture", () => {
  let process: ChildProcess;
  let endpoint: string;
  let address: string;
  let layout: StorageLayout;
  let iface: Interface;
  let counter = 0;
  let deployer: string;
  let compilerInput: StorageCompilerInput;
  let compilerOutput: StorageCompilerOutput;
  let artifacts: Record<
    string,
    {
      abi: ConstructorParameters<typeof Interface>[0];
      storageLayout: unknown;
      evm: { bytecode: { object: string } };
    }
  >;
  async function rpc(method: string, params: unknown[]) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++counter, method, params }),
    });
    const result = await response.json();
    if (result.error) throw new Error(result.error.message);
    return result.result;
  }
  const read = (slot: bigint): Promise<Hex> =>
    rpc("eth_getStorageAt", [address, slotHex(slot), "latest"]);
  async function value(label: string, steps: PathStep[] = []) {
    const index = layout.storage.findIndex((d) => d.label === label);
    const location = await resolveLocation(layout, index, steps, read);
    return decodeStorageValue(layout, location, read);
  }
  async function getter(name: string, args: unknown[] = []) {
    const data = iface.encodeFunctionData(name, args);
    return iface.decodeFunctionResult(
      name,
      await rpc("eth_call", [{ to: address, data }, "latest"])
    );
  }
  async function send(data: string, to?: string) {
    const hash = await rpc("eth_sendTransaction", [
      { from: deployer, data, ...(to ? { to } : {}), gas: "0xe4e1c0" },
    ]);
    for (let attempt = 0; attempt < 100; attempt++) {
      const receipt = await rpc("eth_getTransactionReceipt", [hash]);
      if (receipt) {
        expect(receipt.status).toBe("0x1");
        return receipt;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("Local fixture transaction was not mined.");
  }
  async function deploy(name: string, args: unknown[] = []) {
    const artifact = artifacts[name];
    return (
      await send(
        `0x${artifact.evm.bytecode.object}${new Interface(artifact.abi).encodeDeploy(args).slice(2)}`
      )
    ).contractAddress as string;
  }
  async function transact(
    to: string,
    contract: string,
    fn: string,
    args: unknown[]
  ) {
    return send(
      new Interface(artifacts[contract].abi).encodeFunctionData(fn, args),
      to
    );
  }
  async function session(target: string, number?: bigint) {
    return StorageReadSession.create({
      chainId: 31337,
      address: target,
      endpoint: "anvil-fixture",
      blockNumber: number,
      signal: new AbortController().signal,
      rpc: {
        chainId: async () => Number(BigInt(await rpc("eth_chainId", []))),
        block: async (number) => {
          const block = await rpc("eth_getBlockByNumber", [
            number === undefined ? "latest" : `0x${number.toString(16)}`,
            false,
          ]);
          return { number: BigInt(block.number), hash: block.hash };
        },
        word: (address, slot, block) =>
          rpc("eth_getStorageAt", [
            address,
            slot,
            `0x${block.number.toString(16)}`,
          ]),
        code: (address, block) =>
          rpc("eth_getCode", [address, `0x${block.number.toString(16)}`]),
        call: (address, data, block) =>
          rpc("eth_call", [
            { to: address, data },
            `0x${block.number.toString(16)}`,
          ]),
      },
    });
  }
  beforeAll(async () => {
    const server = createServer();
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve)
    );
    const port = (server.address() as { port: number }).port;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    endpoint = `http://127.0.0.1:${port}`;
    process = spawn(
      "anvil",
      ["--host", "127.0.0.1", "--port", String(port), "--silent"],
      { stdio: "ignore" }
    );
    let spawnError: Error | undefined;
    process.on("error", (error) => {
      spawnError = error;
    });
    for (let attempt = 0; ; attempt++) {
      if (spawnError) throw spawnError;
      try {
        await rpc("eth_chainId", []);
        break;
      } catch {
        if (attempt === 100)
          throw new Error("Local Anvil fixture did not start.");
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
    }
    const source = readFileSync(
      new URL("./fixtures/InspectorFixture.sol", import.meta.url),
      "utf8"
    );
    compilerInput = {
      language: "Solidity",
      sources: { "Fixture.sol": { content: source } },
      settings: {
        outputSelection: {
          "*": {
            "*": [
              "abi",
              "storageLayout",
              "evm.bytecode.object",
              "evm.deployedBytecode",
            ],
            "": ["ast"],
          },
        },
      },
    };
    const output = JSON.parse(solc.compile(JSON.stringify(compilerInput)));
    expect(
      output.errors?.filter(
        (e: { severity: string }) => e.severity === "error"
      ) ?? []
    ).toEqual([]);
    compilerOutput = output;
    artifacts = output.contracts["Fixture.sol"];
    const contract = output.contracts["Fixture.sol"].InspectorFixture;
    layout = parseStorageLayout(contract.storageLayout);
    iface = new Interface(contract.abi);
    const accounts = await rpc("eth_accounts", []);
    deployer = accounts[0];
    const hash = await rpc("eth_sendTransaction", [
      {
        from: accounts[0],
        data: `0x${contract.evm.bytecode.object}`,
        gas: "0xe4e1c0",
      },
    ]);
    let receipt;
    for (let attempt = 0; attempt < 100; attempt++) {
      receipt = await rpc("eth_getTransactionReceipt", [hash]);
      if (receipt) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(receipt.status).toBe("0x1");
    address = receipt.contractAddress;
  }, 30000);
  afterAll(async () => {
    if (process && process.exitCode === null) {
      const exited = new Promise<void>((resolve) =>
        process.once("exit", () => resolve())
      );
      process.kill("SIGTERM");
      await exited;
    }
  });
  it("decodes address, bool, negative int24 and bytes5 sharing one word", async () => {
    for (const field of ["owner", "enabled", "signedSmall", "marker"]) {
      const actual = await value(field);
      const expected = (await getter(field))[0];
      expect(actual.value).toBe(
        typeof expected === "bigint"
          ? expected.toString()
          : typeof expected === "string"
            ? expected.toLowerCase()
            : expected
      );
    }
    expect(
      new Set(
        layout.storage
          .filter((d) =>
            ["owner", "enabled", "signedSmall", "marker"].includes(d.label)
          )
          .map((d) => d.slot)
      ).size
    ).toBe(1);
  });
  it("packs uint24 array elements without crossing slot boundaries", async () => {
    for (const index of [0, 9, 10, 11]) {
      const actual = await value("packed", [
        { kind: "index", index: String(index) },
      ]);
      expect(actual.value).toBe(
        (await getter("packed", [index]))[0].toString()
      );
    }
  });
  it("resolves nested dynamic arrays", async () => {
    for (const [i, j] of [
      [0, 0],
      [0, 1],
      [1, 0],
    ])
      expect(
        (
          await value("nested", [
            { kind: "index", index: String(i) },
            { kind: "index", index: String(j) },
          ])
        ).value
      ).toBe((await getter("nested", [i, j]))[0].toString());
  });
  it("uses full multi-slot struct strides and member offsets", async () => {
    for (const i of [0, 1]) {
      const expected = await getter("records", [i]);
      for (const member of [0, 1, 2])
        expect(
          (
            await value("records", [
              { kind: "index", index: String(i) },
              { kind: "member", index: member },
            ])
          ).value
        ).toBe(expected[member].toString());
    }
  });
  it("resolves nested address/signed mapping keys and packed struct values", async () => {
    const owner = (await getter("owner"))[0];
    const expected = await getter("ledger", [owner, -7]);
    for (const member of [0, 1, 2])
      expect(
        (
          await value("ledger", [
            { kind: "key", key: owner },
            { kind: "key", key: "-7" },
            { kind: "member", index: member },
          ])
        ).value
      ).toBe(expected[member].toString());
  });
  it("uses string/bytes unpadded mapping keys and left-aligned fixed bytes keys", async () => {
    for (const [name, key] of [
      ["names", "storage 🔍"],
      ["blobs", "0x0100ff"],
      ["tags", "0x010203"],
    ])
      expect((await value(name, [{ kind: "key", key }])).value).toBe(
        (await getter(name, [key]))[0].toString()
      );
  });
  it("decodes empty, 31-, 32- and 33-byte strings", async () => {
    for (const field of ["empty", "shortText", "boundaryText", "longText"])
      expect((await value(field)).value).toBe((await getter(field))[0]);
  });
  it("enforces array bounds and handles bounded byte previews", async () => {
    await expect(
      value("packed", [{ kind: "index", index: "12" }])
    ).rejects.toThrow("outside");
    const index = layout.storage.findIndex((d) => d.label === "longText");
    const result = await decodeStorageValue(
      layout,
      rootLocation(layout, index),
      read,
      10
    );
    expect(result).toMatchObject({
      value: "abcdefghij",
      length: 33n,
      truncated: true,
    });
  });
  it("does not read a mapping base as a value or eagerly enumerate structs", async () => {
    const unread = async (): Promise<Hex> => {
      throw new Error("Unexpected read");
    };
    const location = rootLocation(
      layout,
      layout.storage.findIndex((d) => d.label === "ledger")
    );
    expect((await decodeStorageValue(layout, location, unread)).kind).toBe(
      "mapping"
    );
    const struct = await childLocation(
      layout,
      await childLocation(
        layout,
        location,
        { kind: "key", key: (await getter("owner"))[0] },
        unread
      ),
      { kind: "key", key: "-7" },
      unread
    );
    expect((await decodeStorageValue(layout, struct, unread)).kind).toBe(
      "struct"
    );
  });
  it("collects real transaction-boundary insertions, updates and clears at the delegate storage owner", async () => {
    const implementation = await deploy("StorageV2");
    const proxy = await deploy("FixtureProxy", [implementation]);
    for (const [before, after] of [
      [0n, 81n],
      [81n, 42n],
      [42n, 0n],
    ]) {
      const receipt = await transact(proxy, "StorageV2", "setWide", [after]);
      const evidence = await collectStorageTransaction(
        31337,
        receipt.transactionHash,
        rpc
      );
      expect(evidence.changes).toEqual([
        {
          address: proxy.toLowerCase(),
          slot: slotHex(0n),
          before: slotHex(before),
          after: slotHex(after),
        },
      ]);
      expect(evidence.block.hash).toBe(receipt.blockHash);
    }
  });
  it("resolves an actual historical proxy upgrade and preserves the two layouts in a comparison", async () => {
    const v1 = await deploy("StorageV1");
    const v2 = await deploy("StorageV2");
    const proxy = await deploy("FixtureProxy", [v1]);
    const first = await transact(proxy, "StorageV1", "setPacked", [11, 22]);
    await transact(proxy, "FixtureProxy", "upgradeTo", [v2]);
    const last = await transact(proxy, "StorageV2", "setWide", [33]);
    const before = await session(proxy, BigInt(first.blockNumber));
    const after = await session(proxy, BigInt(last.blockNumber));
    const oldCode = await resolveStorageCode(before);
    const newCode = await resolveStorageCode(after);
    expect(oldCode.codeAddress).toBe(v1.toLowerCase());
    expect(newCode.codeAddress).toBe(v2.toLowerCase());
    const oldScope = {
      id: "root",
      label: "Old",
      root: "0",
      provenance: "compiler" as const,
      layout: parseStorageLayout(artifacts.StorageV1.storageLayout),
    };
    const newScope = {
      ...oldScope,
      label: "New",
      layout: parseStorageLayout(artifacts.StorageV2.storageLayout),
    };
    const comparison = await compareStorageLocation(
      {
        session: before,
        code: oldCode.code,
        codeAddress: oldCode.codeAddress,
        scope: oldScope,
      },
      {
        session: after,
        code: newCode.code,
        codeAddress: newCode.codeAddress,
        scope: newScope,
      },
      rootLocation(newScope.layout, 0)
    );
    expect(
      comparison.before.interpretations.map((v) => v.value?.value)
    ).toEqual(["11", "22"]);
    expect(comparison.after.interpretations[0].value?.value).toBe("33");
    expect(await rpc("eth_getStorageAt", [v2, slotHex(0n), "latest"])).toBe(
      slotHex(0n)
    );
  });
  it("preserves the original proxy runtime and decodes its private declarations against an independent getter", async () => {
    const implementation = await deploy("StorageV2");
    const proxy = await deploy("FixtureProxyOwned", [implementation]);
    const pinned = await session(proxy);
    const code = await resolveStorageCode(pinned);
    expect(code.ownerCode).toBe(await pinned.code(proxy));
    expect(code.code).toBe(await pinned.code(implementation));
    expect(code.ownerCode).not.toBe(code.code);
    const ownerLayout = parseStorageLayout(
      artifacts.FixtureProxyOwned.storageLayout
    );
    const ownIndex = ownerLayout.storage.findIndex(
      (d) => d.label === "ownCounter"
    );
    const action = pinned.action();
    const decoded = await decodeStorageValue(
      ownerLayout,
      rootLocation(ownerLayout, ownIndex),
      action.read
    );
    const ownInterface = new Interface(artifacts.FixtureProxyOwned.abi);
    const result = ownInterface.decodeFunctionResult(
      "readOwnCounter",
      await rpc("eth_call", [
        { to: proxy, data: ownInterface.encodeFunctionData("readOwnCounter") },
        "latest",
      ])
    );
    expect(decoded.value).toBe(String(result[0]));
    expect(decoded.value).toBe("41");
    expect(
      await rpc("eth_getStorageAt", [implementation, slotHex(0n), "latest"])
    ).toBe(slotHex(0n));
    await action.finish();
  });
  it("resolves historical beacon implementations and canonical minimal proxy storage", async () => {
    const v1 = await deploy("StorageV1");
    const v2 = await deploy("StorageV2");
    const beacon = await deploy("FixtureBeacon", [v1]);
    const proxy = await deploy("FixtureBeaconProxy", [beacon]);
    const first = await transact(proxy, "StorageV1", "setPacked", [66, 77]);
    await transact(beacon, "FixtureBeacon", "upgradeTo", [v2]);
    expect(
      (
        await resolveStorageCode(
          await session(proxy, BigInt(first.blockNumber))
        )
      ).codeAddress
    ).toBe(v1.toLowerCase());
    expect((await resolveStorageCode(await session(proxy))).codeAddress).toBe(
      v2.toLowerCase()
    );
    const runtime = `363d3d373d3d3d363d73${v1.slice(2)}5af43d82803e903d91602b57fd5bf3`;
    const clone = (await send(`0x3d602d80600a3d3981f3${runtime}`))
      .contractAddress;
    await transact(clone, "StorageV1", "setPacked", [99, 100]);
    const cloneSession = await session(clone);
    const code = await resolveStorageCode(cloneSession);
    expect(code.codeAddress).toBe(v1.toLowerCase());
    expect(code.hops[0].kind).toBe("minimal");
    expect(await cloneSession.action().read(0n)).toBe(
      slotHex(99n + (100n << 128n))
    );
  });
  it("decodes actual annotated namespace state with independently executed getters", async () => {
    const target = await deploy("NamespaceFixture");
    const declarations = namespaceDeclarations(compilerOutput);
    const transformed = JSON.parse(
      solc.compile(
        JSON.stringify(namespaceCompilerInput(compilerInput, declarations))
      )
    );
    const scope = namespaceScopes(declarations, transformed).find(
      (s) => s.id === "erc7201:ethsh.fixture.Namespace"
    )!;
    const snapshot = await session(target);
    const action = snapshot.action();
    const typed = await Promise.all(
      scope.layout.storage.map((_, index) =>
        decodeStorageValue(
          scope.layout,
          rootLocation(scope.layout, index, BigInt(scope.root)),
          action.read
        )
      )
    );
    await action.finish();
    const contract = new Interface(artifacts.NamespaceFixture.abi);
    const expected = contract.decodeFunctionResult(
      "getState",
      await rpc("eth_call", [
        { to: target, data: contract.encodeFunctionData("getState") },
        "latest",
      ])
    );
    expect(typed.map((v) => v.value)).toEqual([
      String(expected[0]).toLowerCase(),
      expected[1],
      expected[2].toString(),
    ]);
  });
});
