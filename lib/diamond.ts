import { Fragment, type JsonFragment } from "ethers";
import { isAddress, zeroAddress, type Address, type PublicClient } from "viem";
import { contractAbiFunctionSelector } from "@/lib/contractAbi";

// ERC-2535 loupe. Always query the diamond, never a facet's storage.
export const diamondLoupeAbi = [
  {
    type: "function",
    name: "facets",
    stateMutability: "view",
    inputs: [],
    outputs: [
      {
        type: "tuple[]",
        components: [
          { name: "facetAddress", type: "address" },
          { name: "functionSelectors", type: "bytes4[]" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "facetAddresses",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address[]" }],
  },
  {
    type: "function",
    name: "facetFunctionSelectors",
    stateMutability: "view",
    inputs: [{ name: "facet", type: "address" }],
    outputs: [{ type: "bytes4[]" }],
  },
] as const;

export type DiamondFacet = { address: Address; selectors: string[] };
export type LoadedDiamondFacet = DiamondFacet & {
  name: string;
  abi: JsonFragment[];
  inferred: boolean;
  missingSelectors: string[];
};
export type Diamond = {
  facets: LoadedDiamondFacet[];
  abi: JsonFragment[];
  inferredSelectors: string[];
};
const MAX_FACETS = 256;
const MAX_SELECTORS = 8192;

/** Bounded parallel work without flooding verification providers or RPCs. */
async function mapFacets<T, R>(
  items: T[],
  task: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await task(items[index]);
      }
    })
  );
  return results;
}

function validateFacets(
  raw: readonly { facetAddress: string; functionSelectors: readonly string[] }[]
): DiamondFacet[] | null {
  if (!raw.length || raw.length > MAX_FACETS) return null;
  const addresses = new Set<string>();
  const selectors = new Set<string>();
  const facets: DiamondFacet[] = [];
  for (const item of raw) {
    const address = item.facetAddress.toLowerCase();
    if (
      !isAddress(address) ||
      address === zeroAddress ||
      addresses.has(address) ||
      !item.functionSelectors.length
    )
      return null;
    addresses.add(address);
    const owned: string[] = [];
    for (const value of item.functionSelectors) {
      const selector = value.toLowerCase();
      if (
        !/^0x[0-9a-f]{8}$/.test(selector) ||
        selectors.has(selector) ||
        selectors.size >= MAX_SELECTORS
      )
        return null;
      selectors.add(selector);
      owned.push(selector);
    }
    facets.push({ address: item.facetAddress as Address, selectors: owned });
  }
  return facets;
}

/** Fresh loupe discovery on every load, including legacy metadata-cache hits. */
export async function discoverDiamond(
  client: PublicClient,
  address: Address
): Promise<DiamondFacet[] | null> {
  try {
    const raw = await client.readContract({
      address,
      abi: diamondLoupeAbi,
      functionName: "facets",
    });
    return validateFacets(raw);
  } catch {
    // Some diamonds have too many selectors for a single facets() eth_call.
    try {
      const blockNumber = await client.getBlockNumber();
      const addresses = await client.readContract({
        address,
        abi: diamondLoupeAbi,
        functionName: "facetAddresses",
        blockNumber,
      });
      if (!addresses.length || addresses.length > MAX_FACETS) return null;
      const raw = await mapFacets([...addresses], async (facetAddress) => ({
        facetAddress,
        functionSelectors: await client.readContract({
          address,
          abi: diamondLoupeAbi,
          functionName: "facetFunctionSelectors",
          args: [facetAddress],
          blockNumber,
        }),
      }));
      return validateFacets(raw);
    } catch {
      return null;
    }
  }
}

/** Only functions currently routed to each facet belong in the callable ABI. */
export async function loadDiamond(
  facets: DiamondFacet[],
  load: (
    address: Address
  ) => Promise<{ abi: JsonFragment[]; name: string; inferred?: boolean }>
): Promise<Diamond> {
  const loaded = await mapFacets(facets, async (facet) => {
    const metadata = await load(facet.address).catch(() => ({
      abi: [] as JsonFragment[],
      name: "Unverified facet",
      inferred: false,
    }));
    const allowed = new Set(facet.selectors);
    const found = new Set<string>();
    const abi = metadata.abi.filter((entry) => {
      if (entry.type === "event" || entry.type === "error") return true;
      const selector = contractAbiFunctionSelector(entry);
      if (!selector || !allowed.has(selector) || found.has(selector))
        return false;
      found.add(selector);
      return true;
    });
    return {
      ...facet,
      name: metadata.name,
      abi,
      inferred: Boolean(metadata.inferred),
      missingSelectors: facet.selectors.filter(
        (selector) => !found.has(selector)
      ),
    };
  });
  const merged = new Map<string, JsonFragment>();
  const inferredSelectors: string[] = [];
  for (const facet of loaded) {
    for (const entry of facet.abi) {
      const selector = contractAbiFunctionSelector(entry);
      if (facet.inferred && selector) inferredSelectors.push(selector);
      try {
        const key =
          selector ?? `${entry.type}:${Fragment.from(entry).format("sighash")}`;
        if (!merged.has(key)) merged.set(key, entry);
      } catch {
        /* Ignore malformed metadata entries. */
      }
    }
  }
  return { facets: loaded, abi: [...merged.values()], inferredSelectors };
}
