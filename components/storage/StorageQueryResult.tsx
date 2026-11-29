"use client";

import { Box, Button, HStack, Text, VStack } from "@chakra-ui/react";
import { ParamValue } from "@/components/decodedParams/ParamValue";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import { slotHex } from "@/lib/storage/model";
import { StorageLocationDetails } from "./StorageLocationDetails";
import { previewValue, type StorageRow } from "./StorageViews";
import type { Inspection } from "./useStorageInspector";

export function StorageQueryResult({
  row,
  inspection,
  loading,
  onExpand,
}: {
  row: StorageRow;
  inspection: Inspection;
  loading: boolean;
  onExpand(): void;
}) {
  return (
    <Box
      mt={4}
      bg="bg.muted"
      p={3}
      borderRadius="md"
      role="region"
      aria-label="Query result"
    >
      <Text fontSize="xs" fontWeight="medium" mb={1}>
        Result
      </Text>
      <Text
        fontSize="xs"
        fontFamily="mono"
        color="text.secondary"
        overflowWrap="anywhere"
        mb={3}
      >
        {row.location.label}
      </Text>
      {row.error ? (
        <Text color="red.300" fontSize="sm">
          {row.error}
        </Text>
      ) : row.value?.value !== undefined ? (
        <ParamValue
          arg={{
            name: row.location.label,
            baseType: row.value.type.startsWith("contract ")
              ? "address"
              : row.value.type,
            type: row.value.type,
            rawValue: String(row.value.value),
            value: String(row.value.value),
          }}
          chainId={inspection.session.identity.chainId}
          resolveAddressMetadata={false}
          rawUnitLabel="Integer"
        />
      ) : (
        <Text fontSize="sm">{previewValue(row)}</Text>
      )}
      {row.value?.warning && (
        <Text mt={2} fontSize="xs" color="text.secondary">
          {row.value.warning}
        </Text>
      )}
      {row.value?.truncated && (
        <Button
          mt={2}
          size="xs"
          variant="outline"
          isLoading={loading}
          onClick={onExpand}
        >
          Load up to 64 KiB
        </Button>
      )}
      <Box as="details" mt={3} fontSize="xs" color="text.secondary">
        <Text as="summary" cursor="pointer">
          Storage details
        </Text>
        <VStack align="stretch" spacing={2} mt={2}>
          <Box>
            <Text mb={1}>Slot address · byte offset {row.location.offset}</Text>
            <HStack>
              <Text fontFamily="mono" overflowWrap="anywhere" minW={0}>
                {slotHex(row.location.slot)}
              </Text>
              <CopyToClipboard
                textToCopy={slotHex(row.location.slot)}
                size="xs"
                flexShrink={0}
                aria-label="Copy result slot address"
              />
            </HStack>
          </Box>
          {row.value?.raw && (
            <Box>
              <Text mb={1}>Raw storage word (hex)</Text>
              <HStack>
                <Text fontFamily="mono" overflowWrap="anywhere" minW={0}>
                  {row.value.raw}
                </Text>
                <CopyToClipboard
                  textToCopy={row.value.raw}
                  size="xs"
                  flexShrink={0}
                  aria-label="Copy result raw storage word"
                />
              </HStack>
            </Box>
          )}
          <StorageLocationDetails
            inspection={inspection}
            location={row.location}
          />
        </VStack>
      </Box>
    </Box>
  );
}
