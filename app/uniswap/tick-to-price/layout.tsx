import { getMetadata } from "@/utils";

export const metadata = getMetadata({
  title: "Uniswap V3/V4 Tick ↔ Price | ETH.sh",
  description: "Convert between ticks and prices for any token pair.",
  canonical: "https://uniswap.eth.sh/tick-to-price",
  images: "https://eth.sh/api/og/uniswap-tick-to-price",
});

export default function ToolLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
