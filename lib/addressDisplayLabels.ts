import { erc20Abi, type Address } from "viem";
import { getPublicClient } from "@/lib/publicClient";
import { fetchContractAbi } from "@/utils";
import { fetchAddressLabels } from "@/utils/addressLabels";

/** Shared address-return labels: token symbol, verified contract name, then directory labels. */
export async function resolveAddressDisplayLabels(
  address: string,
  chainId?: number,
  cancelled: () => boolean = () => false
): Promise<string[]> {
  try {
    if (!chainId) throw new Error("Chain ID not provided");
    const client = getPublicClient(chainId);
    await client.getBytecode({ address: address as Address });
    if (cancelled()) return [];
    try {
      const symbol = await client.readContract({
        address: address as Address,
        abi: erc20Abi,
        functionName: "symbol",
      });
      return symbol ? [symbol] : [];
    } catch {
      if (cancelled()) return [];
      const contract = await fetchContractAbi({ address, chainId });
      return contract?.name ? [contract.name] : [];
    }
  } catch {
    return cancelled() ? [] : fetchAddressLabels(address, chainId);
  }
}
