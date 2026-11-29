"use client";

import {
  Box,
  Skeleton,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  VisuallyHidden,
} from "@chakra-ui/react";

export function StorageTableSkeleton() {
  return (
    <Box
      role="status"
      aria-label="Loading storage slots"
      aria-busy="true"
      overflowX="auto"
      sx={{
        "@media (prefers-reduced-motion: reduce)": {
          "& *": { animation: "none !important" },
        },
      }}
    >
      <VisuallyHidden>Loading storage slots…</VisuallyHidden>
      <Table size="sm" aria-hidden="true">
        <Thead>
          <Tr>
            <Th>Slot</Th>
            <Th>Physical slot</Th>
            <Th>Value</Th>
          </Tr>
        </Thead>
        <Tbody>
          {Array.from({ length: 16 }, (_, index) => (
            <Tr key={index}>
              <Td py={4}>
                <Skeleton h={3} w={6} />
              </Td>
              <Td>
                <Skeleton h={3} w="85%" minW="120px" />
              </Td>
              <Td>
                <Skeleton
                  h={3}
                  w={index % 3 === 0 ? "75%" : "90%"}
                  minW="160px"
                />
              </Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
    </Box>
  );
}
