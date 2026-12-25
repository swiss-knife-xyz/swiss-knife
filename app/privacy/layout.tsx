import { getMetadata } from "@/utils";

export const metadata = getMetadata({
  title: "Privacy Protocols | ETH.sh",
  description:
    "Compare Ethereum privacy tools by fees and what they hide about senders, recipients and amounts. Explore shielded pools, stealth addresses and confidential tokens.",
  canonical: "https://privacy.eth.sh/",
  images: "https://eth.sh/api/og/privacy",
});

const PrivacyLayout = ({ children }: { children: React.ReactNode }) => {
  return <>{children}</>;
};

export default PrivacyLayout;
