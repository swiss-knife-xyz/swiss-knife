"use client";
import { Box, Heading, HStack, SimpleGrid, Text } from "@chakra-ui/react";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import type { StorageComparison as Comparison } from "@/lib/storage/compare";
export function StorageComparison({ comparison }: { comparison: Comparison }) {
  return (
    <Box borderWidth="1px" borderColor="whiteAlpha.200" borderRadius="md" p={4}>
      <Heading size="sm" mb={3}>
        Snapshot comparison
      </Heading>
      <Text fontSize="sm" mb={4}>
        {comparison.rawChanged === undefined
          ? "Unavailable"
          : comparison.rawChanged
            ? "Changed"
            : "Unchanged"}
        {comparison.valueChanged === true ? " · Value changed" : ""}
      </Text>
      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
        {(["before", "after"] as const).map((side) => {
          const value = comparison[side];
          return (
            <Box key={side} minW={0}>
              <HStack justify="space-between">
                <Heading size="xs">
                  {side === "before" ? "Before" : "After"}
                </Heading>
                <Text fontSize="xs">Block {value.block.number}</Text>
              </HStack>
              <Text
                fontFamily="mono"
                fontSize="xs"
                color="text.secondary"
                overflowWrap="anywhere"
                mt={2}
              >
                Code {value.codeAddress}
              </Text>
              <HStack mt={3}>
                <Text fontFamily="mono" fontSize="xs" overflowWrap="anywhere">
                  {value.word ?? "Raw word unavailable"}
                </Text>
                {value.word && <CopyToClipboard textToCopy={value.word} />}
              </HStack>
              {value.interpretations.map((entry, index) => (
                <Box mt={3} key={index}>
                  <Text fontSize="xs" color="text.secondary">
                    {entry.location.label} ·{" "}
                    {entry.value?.type ?? entry.location.type} · byte{" "}
                    {entry.location.offset}
                  </Text>
                  <Text fontFamily="mono" fontSize="sm" overflowWrap="anywhere">
                    {entry.unavailable
                      ? "Value unavailable"
                      : entry.value?.value !== undefined
                        ? String(entry.value.value)
                        : entry.value?.length !== undefined
                          ? `${entry.value.length} items / bytes`
                          : "Container"}
                  </Text>
                  {entry.value?.truncated && (
                    <Text fontSize="xs">Truncated</Text>
                  )}
                </Box>
              ))}
              {!value.interpretations.length && (
                <Text fontSize="xs" mt={3} color="text.secondary">
                  No matching layout
                </Text>
              )}
            </Box>
          );
        })}
      </SimpleGrid>
      {!!comparison.notes.length && (
        <Box as="details" mt={3} fontSize="xs" color="text.secondary">
          <Text as="summary" cursor="pointer">
            Comparison notes
          </Text>
          {comparison.notes.map((note) => (
            <Text mt={2} key={note}>
              {note}
            </Text>
          ))}
        </Box>
      )}
    </Box>
  );
}
