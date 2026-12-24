import { getMetadata } from "@/utils";

export const metadata = getMetadata({
  title: "Viem & RPC Simulator | ETH.sh",
  description:
    "Simulate a viem error or raw eth_call JSON request on Tenderly.",
  canonical: "https://calldata.eth.sh/viem-error-simulate",
  images: "https://eth.sh/api/og/calldata-viem-error-simulate",
});

const ViemErrorSimulateLayout = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  return <>{children}</>;
};

export default ViemErrorSimulateLayout;
