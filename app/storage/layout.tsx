import { getMetadata } from "@/utils";
export const metadata = getMetadata({
  title: "Storage Explorer | ETH.sh",
  description:
    "Explore EVM storage slots, decoded values, mappings and historical state. An evm.storage alternative.",
  canonical: "https://storage.eth.sh/",
  images: "https://eth.sh/api/og/storage",
});
export default function StorageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
