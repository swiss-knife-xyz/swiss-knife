"use client";
import { Box, Text } from "@chakra-ui/react";
import type { LayoutArtifact } from "@/lib/storage/model";
import { rootLocation } from "@/lib/storage/access";
import { StorageViews } from "./StorageViews";

export function StorageExamplePreview({
  artifact,
}: {
  artifact: LayoutArtifact;
}) {
  const scope = artifact.scopes[0];
  return (
    <Box mt={6} aria-busy="true" aria-label="Example storage map">
      <Text fontSize="xs" color="text.secondary" mb={3} role="status">
        Loading live values…
      </Text>
      <StorageViews
        view="map"
        layout={scope.layout}
        rows={scope.layout.storage
          .slice(0, 50)
          .map((_, index) => ({
            id: `preview:${index}`,
            location: rootLocation(scope.layout, index, BigInt(scope.root)),
            pending: true,
          }))}
        onSelect={() => {}}
      />
    </Box>
  );
}
