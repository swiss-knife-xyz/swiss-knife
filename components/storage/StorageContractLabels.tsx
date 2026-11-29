"use client";
import { useEffect, useState } from "react";
import { HStack, Tag } from "@chakra-ui/react";
import { resolveAddressDisplayLabels } from "@/lib/addressDisplayLabels";
import { useCustomChains } from "@/lib/customChains/store";

export function StorageContractLabels({
  address,
  chainId,
}: {
  address: string;
  chainId: number;
}) {
  const saved = useCustomChains();
  const identity = `${chainId}:${address.toLowerCase()}:${saved.revision}`;
  const [result, setResult] = useState<{
    identity: string;
    labels: string[];
  }>();
  useEffect(() => {
    if (!saved.ready) return;
    let cancelled = false;
    resolveAddressDisplayLabels(address, chainId, () => cancelled)
      .then((labels) => {
        if (!cancelled) setResult({ identity, labels });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [address, chainId, identity, saved.ready]);
  if (result?.identity !== identity || !saved.ready || !result.labels.length)
    return null;
  return (
    <HStack spacing={1} flexWrap="wrap" aria-label="Contract labels">
      {[...new Set(result.labels)].map((label) => (
        <Tag
          key={label}
          size="sm"
          color="blue.200"
          bg="whiteAlpha.100"
          maxW="full"
          overflowWrap="anywhere"
        >
          {label}
        </Tag>
      ))}
    </HStack>
  );
}
