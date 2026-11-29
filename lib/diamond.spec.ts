import { expect, it, vi } from "vitest";
import { Interface } from "ethers";
import type { PublicClient } from "viem";
import { discoverDiamond, loadDiamond } from "./diamond";

const diamond = "0x0000000000000000000000000000000000000001";
const a = "0x0000000000000000000000000000000000000002";
const b = "0x0000000000000000000000000000000000000003";
const iface = new Interface([
  "function foo() view returns (uint256)",
  "function bar(uint256)",
  "function removed()",
  "event Updated(uint256)",
  "error Failed()",
]);
const abi = JSON.parse(iface.formatJson());
const foo = iface.getFunction("foo")!.selector;
const bar = iface.getFunction("bar")!.selector;

it("discovers current routing without requiring ERC-165 and includes immutable self facets", async () => {
  const readContract = vi.fn().mockResolvedValue([
    { facetAddress: diamond, functionSelectors: [foo] },
    { facetAddress: a, functionSelectors: [bar] },
  ]);
  expect(
    await discoverDiamond({ readContract } as unknown as PublicClient, diamond)
  ).toEqual([
    { address: diamond, selectors: [foo] },
    { address: a, selectors: [bar] },
  ]);
  expect(readContract).toHaveBeenCalledWith(
    expect.objectContaining({ address: diamond, functionName: "facets" })
  );
});

it("falls back to smaller loupe calls when facets() fails", async () => {
  const readContract = vi
    .fn()
    .mockRejectedValueOnce(new Error("response too large"))
    .mockResolvedValueOnce([a, b])
    .mockResolvedValueOnce([foo])
    .mockResolvedValueOnce([bar]);
  expect(
    await discoverDiamond(
      {
        readContract,
        getBlockNumber: vi.fn().mockResolvedValue(123n),
      } as unknown as PublicClient,
      diamond
    )
  ).toEqual([
    { address: a, selectors: [foo] },
    { address: b, selectors: [bar] },
  ]);
  for (const [call] of readContract.mock.calls.slice(1))
    expect(call.blockNumber).toBe(123n);
  for (const [call] of readContract.mock.calls)
    expect(call.address).toBe(diamond);
});

it.each(
  [
    [],
    [{ facetAddress: a, functionSelectors: [] }],
    [
      {
        facetAddress: "0x0000000000000000000000000000000000000000",
        functionSelectors: [foo],
      },
    ],
    [
      { facetAddress: a, functionSelectors: [foo] },
      { facetAddress: b, functionSelectors: [foo] },
    ],
    [{ facetAddress: a, functionSelectors: ["0x123"] }],
    Array.from({ length: 257 }, () => ({
      facetAddress: a,
      functionSelectors: [foo],
    })),
  ].map((raw) => [raw])
)("rejects malformed or ambiguous routing %#", async (raw) => {
  expect(
    await discoverDiamond(
      {
        readContract: vi.fn().mockResolvedValue(raw),
      } as unknown as PublicClient,
      diamond
    )
  ).toBeNull();
});

it("returns no diamond for ordinary contracts that reject both loupe calls", async () => {
  expect(
    await discoverDiamond(
      {
        readContract: vi.fn().mockRejectedValue(new Error("revert")),
      } as unknown as PublicClient,
      diamond
    )
  ).toBeNull();
});

it("filters removed functions, merges events/errors, and preserves inferred provenance per selector", async () => {
  const result = await loadDiamond(
    [
      { address: a, selectors: [foo] },
      { address: b, selectors: [bar] },
    ],
    async (address) => ({ name: address, abi, inferred: address === b })
  );
  expect(
    result.abi.filter((x) => x.type === "function").map((x) => x.name)
  ).toEqual(["foo", "bar"]);
  expect(result.abi.filter((x) => x.type === "event")).toHaveLength(1);
  expect(result.abi.filter((x) => x.type === "error")).toHaveLength(1);
  expect(result.inferredSelectors).toEqual([bar]);
  expect(result.facets[0].missingSelectors).toEqual([]);
});

it("keeps working facets when another ABI is unavailable, without inventing parameter types", async () => {
  const result = await loadDiamond(
    [
      { address: a, selectors: [foo] },
      { address: b, selectors: [bar] },
    ],
    async (address) => {
      if (address === b) throw new Error("unavailable");
      return { name: "Facet A", abi };
    }
  );
  expect(result.facets[1].missingSelectors).toEqual([bar]);
  expect(
    result.abi.filter((x) => x.type === "function").map((x) => x.name)
  ).toEqual(["foo"]);
});
