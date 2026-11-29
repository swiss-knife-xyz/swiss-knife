"use client";

import {
  Box,
  Flex,
  HStack,
  IconButton,
  Link,
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverBody,
  Portal,
  Text,
  Tooltip,
} from "@chakra-ui/react";
import { ExternalLink, Info } from "lucide-react";
import { useMemo } from "react";
import type { Diamond } from "@/lib/diamond";
import { DarkSelect } from "@/components/DarkSelect";
import { ContractAddressLink } from "@/components/ContractTabs";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import { getPath } from "@/utils";
import subdomains from "@/subdomains";

export function DiamondFacetsPanel({
  diamond,
  chainId,
  selectedFacet,
  onSelect,
}: {
  diamond: Diamond;
  chainId: number;
  selectedFacet: string;
  onSelect: (address: string) => void;
}) {
  const options = useMemo(
    () => [
      { value: "", label: "All facets" },
      ...diamond.facets.map((item) => ({
        value: item.address.toLowerCase(),
        label: diamond.facets.some(
          (other) => other !== item && other.name === item.name
        )
          ? `${item.name} (${item.address.slice(0, 6)}…${item.address.slice(-4)})`
          : item.name,
      })),
    ],
    [diamond.facets]
  );
  const counts = useMemo(
    () =>
      Object.fromEntries([
        [
          "",
          diamond.facets.reduce(
            (total, item) => total + item.selectors.length,
            0
          ),
        ],
        ...diamond.facets.map((item) => [
          item.address.toLowerCase(),
          item.selectors.length,
        ]),
      ]),
    [diamond.facets]
  );
  const facet = diamond.facets.find(
    (item) => item.address.toLowerCase() === selectedFacet
  );
  const visibleFacets = facet ? [facet] : diamond.facets;
  const missing = visibleFacets.flatMap((item) => item.missingSelectors);
  const inferred = visibleFacets.some((item) => item.inferred);

  const functionCount = counts[selectedFacet] ?? counts[""];

  return (
    <Box my={3} p={3} bg="rgba(59,130,246,0.12)" borderRadius="lg">
      <HStack spacing={1} mb={3}>
        <Text as="h2" fontSize="sm" fontWeight="semibold" color="text.primary">
          Diamond Proxy
        </Text>
        <Popover placement="bottom-start" trigger="hover" isLazy>
          <PopoverTrigger>
            <IconButton
              aria-label="About Diamond Proxy"
              icon={<Info size={14} />}
              variant="ghost"
              size="xs"
              minW={6}
              h={6}
              color="text.secondary"
            />
          </PopoverTrigger>
          <Portal>
            <PopoverContent
              bg="bg.subtle"
              borderColor="border.default"
              w="18rem"
              maxW="calc(100vw - 32px)"
            >
              <PopoverBody p={3}>
                <Text fontSize="xs" color="text.secondary" mb={2}>
                  ERC-2535 routes calls through one diamond to multiple facet
                  contracts that share its storage.
                </Text>
                <Link
                  href="https://eip.tools/eip/2535"
                  isExternal
                  rel="noopener noreferrer"
                  fontSize="xs"
                  color="primary.400"
                  display="inline-flex"
                  alignItems="center"
                  gap={1}
                >
                  ERC-2535 <ExternalLink size={12} />
                </Link>
              </PopoverBody>
            </PopoverContent>
          </Portal>
        </Popover>
      </HStack>
      <Flex gap={3} align="center" flexWrap="wrap">
        <Text fontSize="xs" color="text.secondary" flexShrink={0}>
          Facet{" "}
          <Text as="span" color="text.tertiary">
            ({diamond.facets.length})
          </Text>
        </Text>
        <DarkSelect
          ariaLabel="Diamond facet"
          placeholder="Search facets…"
          size="sm"
          options={options}
          optionCounts={counts}
          selectedOption={
            options.find((option) => option.value === selectedFacet) ??
            options[0]
          }
          setSelectedOption={(option) => {
            if (option) onSelect(String(option.value));
          }}
          boxProps={{ flex: { base: "1 1 220px", sm: "0 1 320px" }, minW: 0 }}
        />
        {facet && (
          <HStack spacing={1} ml={{ sm: "auto" }}>
            <Tooltip label={facet.address}>
              <ContractAddressLink
                address={facet.address}
                chainId={chainId}
                href={`${getPath(subdomains.CONTRACT.base)}${chainId}/${facet.address}`}
                aria-label={`Open facet ${facet.name}`}
                isExternal
                fontFamily="mono"
                fontSize="xs"
                color="text.secondary"
                _hover={{ color: "primary.400" }}
              >
                {facet.address.slice(0, 6)}…{facet.address.slice(-4)}{" "}
                <ExternalLink
                  size={12}
                  style={{ display: "inline", verticalAlign: "middle" }}
                />
              </ContractAddressLink>
            </Tooltip>
            <CopyToClipboard textToCopy={facet.address} />
          </HStack>
        )}
        <Text fontSize="xs" color="text.tertiary" whiteSpace="nowrap">
          {functionCount} {functionCount === 1 ? "function" : "functions"}
        </Text>
        {inferred && (
          <Tooltip label="Function names and parameter types were inferred from bytecode.">
            <Text fontSize="xs" color="text.secondary" tabIndex={0}>
              Inferred ABI
            </Text>
          </Tooltip>
        )}
      </Flex>
      {missing.length > 0 && (
        <Box as="details" mt={2}>
          <Text
            as="summary"
            fontSize="xs"
            color="text.secondary"
            cursor="pointer"
          >
            {missing.length} {missing.length === 1 ? "function" : "functions"}{" "}
            without ABI
          </Text>
          <Flex gap={2} flexWrap="wrap" mt={2} maxH="10rem" overflowY="auto">
            {missing.map((selector) => (
              <HStack key={selector} spacing={1}>
                <Text fontFamily="mono" fontSize="xs">
                  {selector}
                </Text>
                <CopyToClipboard textToCopy={selector} />
              </HStack>
            ))}
          </Flex>
        </Box>
      )}
    </Box>
  );
}
