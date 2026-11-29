"use client";

import { Box, HStack, Skeleton, VisuallyHidden } from "@chakra-ui/react";
import type { Ref } from "react";

export function StorageMapSkeleton({
  mapRef,
}: {
  mapRef?: Ref<HTMLDivElement>;
}) {
  return (
    <Box
      role="status"
      aria-label="Loading storage map"
      aria-live="polite"
      aria-busy="true"
      mt={6}
      sx={{
        "@media (prefers-reduced-motion: reduce)": {
          "& *": { animation: "none !important" },
        },
      }}
    >
      <VisuallyHidden>Loading storage map…</VisuallyHidden>
      <Box aria-hidden="true" pointerEvents="none">
        <Box
          p={4}
          borderWidth="1px"
          borderColor="border.default"
          borderRadius="md"
          mb={4}
        >
          <Skeleton h={4} w="140px" mb={3} />
          <Skeleton h={3} w="70%" maxW="420px" />
        </Box>
        <HStack spacing={3} mb={5}>
          <Skeleton h={8} w="60px" />
          <Skeleton h={8} w="60px" />
          <Skeleton h={8} w="60px" />
        </HStack>
        <Box
          ref={mapRef}
          scrollMarginTop="24px"
          borderWidth="1px"
          borderColor="border.default"
          borderRadius="md"
          p={{ base: 3, md: 4 }}
        >
          <HStack
            ml={{ base: "60px", md: "112px" }}
            justify="space-between"
            mb={3}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((index) => (
              <Skeleton key={index} h={2} w={3} />
            ))}
          </HStack>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <HStack key={index} spacing={3} mb={2}>
              <Skeleton
                h={3}
                w={{ base: "48px", md: "100px" }}
                flexShrink={0}
              />
              <HStack flex={1} spacing={1}>
                <Skeleton h="44px" flex={index % 3 === 0 ? 3 : 1} />
                {index % 3 === 0 && <Skeleton h="44px" flex={1} />}
              </HStack>
            </HStack>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
