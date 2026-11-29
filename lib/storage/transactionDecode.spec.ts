import { expect, it, vi } from "vitest";
import { slotHex, type LayoutArtifact, type StorageScope } from "./model";
import {
  decodeTransactionSide,
  transactionBoundaryWord,
  validateTransactionWitness,
} from "./transactionDecode";
import {
  normalizeStoragePrestate,
  type StorageTransactionDocument,
} from "./transaction";
const address = `0x${"11".repeat(20)}` as const;
const document: StorageTransactionDocument = {
  version: 1,
  source: "geth-prestate-diff",
  chainId: 1337,
  transactionHash: slotHex(1n),
  block: { number: "2", hash: slotHex(2n), parentHash: slotHex(3n) },
  transactionIndex: "0",
  status: "success",
  changes: [
    { address, slot: slotHex(0n), before: slotHex(2n), after: slotHex(4n) },
  ],
  accounts: [{ address, beforeCode: "0x6000", lifecycle: "existing" }],
  completeness: "provider-diff",
  warnings: [],
};
const scope: StorageScope = {
  id: "root",
  label: "Root",
  root: "0",
  provenance: "sourcify",
  layout: {
    storage: [{ label: "counter", slot: "0", offset: 0, type: "u" }],
    types: {
      u: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
    },
  },
};
const layoutResolver = vi.fn(
  async (address: string, runtime: `0x${string}`): Promise<LayoutArtifact> => ({
    version: 1,
    chainId: 1337,
    address,
    runtimeMatch: "exact_match",
    runtimeBytecode: runtime,
    name: "Counter",
    scopes: [scope],
    warnings: [],
  })
);
it("decodes raw authoritative words using code known at each boundary without block reads", async () => {
  const args = {
    document,
    change: document.changes[0],
    layoutResolver,
    signal: new AbortController().signal,
  };
  expect(
    (await decodeTransactionSide({ ...args, side: "before" })).fields[0].value
      ?.value
  ).toBe("2");
  expect(
    (await decodeTransactionSide({ ...args, side: "after" })).fields[0].value
      ?.value
  ).toBe("4");
});
it("rejects witness identity, code and before-word disagreement", () => {
  const witness = normalizeStoragePrestate(
    { [address]: { code: "0x6000", storage: { "0x0": "0x2" } } },
    document
  );
  validateTransactionWitness(document, witness);
  expect(() =>
    validateTransactionWitness(document, {
      ...witness,
      blockHash: slotHex(77n),
    })
  ).toThrow(/identity/);
  expect(() =>
    validateTransactionWitness(
      document,
      normalizeStoragePrestate({ [address]: { code: "0x6001" } }, document)
    )
  ).toThrow(/code disagrees/);
  expect(() =>
    validateTransactionWitness(
      document,
      normalizeStoragePrestate(
        { [address]: { storage: { "0x0": "0x9" } } },
        document
      )
    )
  ).toThrow(/word disagrees/);
});
it("treats absent touched words as unknown instead of applying diff omission semantics", () => {
  const witness = normalizeStoragePrestate(
    { [address]: { storage: { "0x5": "0x0" } } },
    document
  );
  expect(
    transactionBoundaryWord(document, witness, address, 5n, "before")
  ).toBe(slotHex(0n));
  expect(() =>
    transactionBoundaryWord(document, witness, address, 6n, "before")
  ).toThrow(/not collected/);
});
it("does not relabel an absent/deleted account with the other side's runtime", async () => {
  const created = {
    ...document,
    accounts: [
      { address, afterCode: "0x6000" as const, lifecycle: "created" as const },
    ],
  };
  const before = await decodeTransactionSide({
    document: created,
    change: created.changes[0],
    side: "before",
    layoutResolver,
    signal: new AbortController().signal,
  });
  expect(before.fields).toHaveLength(0);
  expect(before.contexts).toHaveLength(0);
});

it("follows the USDC legacy pointer and verifies sender/recipient balance mapping slots", async () => {
  const { LEGACY_IMPLEMENTATION_SLOT } = await import("./proxy");
  const { encodeAbiParameters, keccak256 } = await import("viem");
  const sender = "0x63a556c75443b176b5a4078e929e38beb37a1ff2";
  const recipient = "0xab7def16d63c49422bd8692e118ab780eb5410e6";
  const implementation = `0x${"22".repeat(20)}` as const;
  const legacyCode =
    `0x7f${slotHex(LEGACY_IMPLEMENTATION_SLOT).slice(2)}54f4` as const;
  const mapping: StorageScope = {
    ...scope,
    layout: {
      storage: [
        { label: "balanceAndBlacklistStates", slot: "9", offset: 0, type: "m" },
      ],
      types: {
        ...scope.layout.types,
        a: { label: "address", encoding: "inplace", numberOfBytes: "20" },
        m: {
          label: "mapping(address => uint256)",
          encoding: "mapping",
          numberOfBytes: "32",
          key: "a",
          value: "u",
        },
      },
    },
  };
  const keys = [sender, recipient].map((a) =>
    encodeAbiParameters([{ type: "address" }], [a as `0x${string}`])
  );
  const changes = [
    {
      address,
      slot: keccak256(
        encodeAbiParameters(
          [{ type: "address" }, { type: "uint256" }],
          [sender, 9n]
        )
      ),
      before: slotHex(31431248n),
      after: slotHex(26431248n),
    },
    {
      address,
      slot: keccak256(
        encodeAbiParameters(
          [{ type: "address" }, { type: "uint256" }],
          [recipient, 9n]
        )
      ),
      before: slotHex(250000000n),
      after: slotHex(255000000n),
    },
  ];
  const doc = {
    ...document,
    changes,
    mappingKeys: keys,
    accounts: [
      { address, beforeCode: legacyCode, lifecycle: "existing" as const },
    ],
  };
  const witness = normalizeStoragePrestate(
    {
      [address]: {
        code: legacyCode,
        storage: {
          [slotHex(LEGACY_IMPLEMENTATION_SLOT)]:
            `0x${"0".repeat(24)}${implementation.slice(2)}`,
        },
      },
      [implementation]: { code: "0x6000" },
    },
    doc
  );
  const resolver = async (a: `0x${string}`, runtime: `0x${string}`) => ({
    ...(await layoutResolver(a, runtime)),
    scopes: a === implementation ? [mapping] : [],
  });
  for (const [i, change] of changes.entries()) {
    for (const side of ["before", "after"] as const) {
      const result = await decodeTransactionSide({
        document: doc,
        change,
        side,
        witness,
        layoutResolver: resolver,
        signal: new AbortController().signal,
      });
      expect(result.fields).toHaveLength(1);
      expect(result.fields[0].label.toLowerCase()).toContain(
        [sender, recipient][i]
      );
      expect(result.fields[0].value?.value).toBe(
        BigInt(change[side]).toString()
      );
    }
  }
  const noKeys = await decodeTransactionSide({
    document: { ...doc, mappingKeys: [] },
    change: changes[0],
    side: "before",
    witness,
    layoutResolver: resolver,
    signal: new AbortController().signal,
  });
  expect(noKeys.fields).toHaveLength(0);
});
