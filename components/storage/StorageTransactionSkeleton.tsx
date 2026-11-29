"use client";
import {
  Box,
  HStack,
  SimpleGrid,
  Skeleton,
  Text,
} from "@chakra-ui/react";

export function StorageTransactionSkeleton({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <Box
      role="status"
      aria-label="Loading storage changes"
      aria-busy="true"
      mt={compact ? 3 : 6}
      sx={{
        "@media (prefers-reduced-motion: reduce)": {
          "& *": { animation: "none !important" },
        },
      }}
    >
      <Text fontSize="xs" color="text.secondary" mb={3}>
        {compact ? "Loading decoded fields…" : "Loading storage changes…"}
      </Text>
      <Box aria-hidden="true">
        {!compact && (
          <SimpleGrid
            columns={3}
            gap={6}
            p={5}
            bg="bg.subtle"
            borderWidth="1px"
            borderColor="border.default"
            borderRadius="lg"
            mb={5}
          >
            {(compact ? [0] : [0, 1, 2]).map((i) => (
              <Box key={i}>
                <Skeleton h={3} w="60%" maxW="100px" mb={3} />
                <Skeleton h={5} w="80%" maxW="150px" />
              </Box>
            ))}
          </SimpleGrid>
        )}
        <Box
          borderWidth="1px"
          borderColor="border.default"
          borderRadius="lg"
          overflow="hidden"
        >
          <HStack bg="bg.subtle" p={4}>
            <Skeleton h={4} w="55%" maxW="360px" />
          </HStack>
          {(compact ? [0] : [0, 1, 2]).map((i) => (
            <Box
              key={i}
              p={4}
              borderTopWidth="1px"
              borderColor="border.default"
            >
              <Skeleton h={3} w="65%" maxW="480px" mb={4} />
              <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
                {[0, 1].map((side) => (
                  <Box key={side}>
                    <Skeleton h={3} w={12} mb={2} />
                    <Skeleton h={8} />
                  </Box>
                ))}
              </SimpleGrid>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
