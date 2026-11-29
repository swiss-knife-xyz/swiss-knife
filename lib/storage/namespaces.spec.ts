import { expect, it } from "vitest";
import solc from "solc";
import {
  namespaceCompilerInput,
  namespaceDeclarations,
  namespaceScopes,
  enrichUnderlyingTypes,
} from "./namespaces";
import { parseStorageLayout } from "./schema";
import { getERC7201StorageSlot } from "@/lib/storageSlots";
import { decodeStorageValue } from "./decode";
import { rootLocation } from "./access";
import { slotHex } from "./model";
import type { StorageCompilerInput } from "./compiler";
const input: StorageCompilerInput = {
  language: "Solidity",
  sources: {
    "Fixture.sol": {
      content: `pragma solidity 0.8.28;
type Counter is uint128;
library TokenState {
  /// @custom:storage-location erc7201:ethsh.fixture.Token
  struct Layout { address owner; bool paused; uint256 supply; mapping(address => uint256) balances; }
}
contract Token { Counter public counter; function storagePointer() internal pure returns (TokenState.Layout storage s) { assembly { s.slot := 0x100 } } }
`,
    },
  },
  settings: {
    outputSelection: {
      "*": { "*": ["storageLayout", "evm.deployedBytecode"], "": ["ast"] },
    },
  },
};
const compile = (i: StorageCompilerInput) =>
  JSON.parse(solc.compile(JSON.stringify(i)));
it("discovers a library annotation and extracts relative packed structure under its ERC-7201 root", () => {
  const original = compile(input);
  const declarations = namespaceDeclarations(original);
  expect(declarations).toHaveLength(1);
  expect(declarations[0].qualifiedType).toBe("TokenState.Layout");
  const transformed = namespaceCompilerInput(input, declarations);
  expect(input.sources["Fixture.sol"].content).not.toContain(
    "__ETHSHNamespace"
  );
  const scopes = namespaceScopes(declarations, compile(transformed));
  expect(scopes[0].root).toBe(
    BigInt(getERC7201StorageSlot("ethsh.fixture.Token")).toString()
  );
  expect(
    scopes[0].layout.storage.map((d) => [d.label, d.slot, d.offset])
  ).toEqual([
    ["owner", "0", 0],
    ["paused", "0", 20],
    ["supply", "1", 0],
    ["balances", "2", 0],
  ]);
});
it("adds a verified AST underlying type without guessing from byte width", async () => {
  const output = compile(input);
  const raw = parseStorageLayout(
    output.contracts["Fixture.sol"].Token.storageLayout
  );
  expect(
    (
      await decodeStorageValue(raw, rootLocation(raw, 0), async () =>
        slotHex(123n)
      )
    ).kind
  ).toBe("unsupported");
  const enriched = enrichUnderlyingTypes(raw, output);
  expect(
    (
      await decodeStorageValue(enriched, rootLocation(enriched, 0), async () =>
        slotHex(123n)
      )
    ).value
  ).toBe("123");
});
it("rejects duplicate namespace identities and transformed compilation failures", () => {
  const output = compile(input);
  const root = output.sources["Fixture.sol"].ast;
  root.nodes.push(
    root.nodes.find(
      (n: { nodeType: string; name?: string }) =>
        n.nodeType === "ContractDefinition" && n.name === "TokenState"
    )
  );
  expect(() => namespaceDeclarations(output)).toThrow("Ambiguous");
  expect(() =>
    namespaceScopes([], { errors: [{ severity: "error" }] })
  ).toThrow("could not extract");
});
