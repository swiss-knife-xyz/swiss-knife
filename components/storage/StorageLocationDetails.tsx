"use client";
import { useEffect, useState } from "react";
import { Box, Button, Text } from "@chakra-ui/react";
import type { Inspection } from "./useStorageInspector";
import { inspectionArtifact } from "./useStorageInspector";
import type { StorageLocation } from "@/lib/storage/model";
import { explainStorageLocation } from "@/lib/storage/derivation";

export function StorageLocationDetails({
  inspection,
  location,
}: {
  inspection: Inspection;
  location: StorageLocation;
}) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState("");
  const artifact = inspectionArtifact(inspection);
  const declaration =
    location.declaration === undefined
      ? undefined
      : inspection.scope?.layout.storage[location.declaration];
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const action = inspection.session.action();
    void (async () => {
      try {
        const result = inspection.scope
          ? await explainStorageLocation(
              inspection.scope,
              location,
              action.read
            )
          : ["Explicit physical slot; no declared layout association."];
        await action.finish();
        if (!cancelled) setLines(result);
      } catch {
        if (!cancelled)
          setError(
            "The derivation could not be reconstructed at this snapshot. The displayed physical slot remains available."
          );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, inspection, location]);
  return (
    <Box mt={3}>
      <Button
        size="xs"
        variant="ghost"
        aria-expanded={open}
        onClick={() => {
          setError("");
          setLines([]);
          setOpen(!open);
        }}
      >
        Slot derivation and source
      </Button>
      {open && (
        <Box mt={2} fontSize="xs" overflowWrap="anywhere">
          <Text color="text.secondary">
            {inspection.scope?.label ?? "Raw slot"} ·{" "}
            {inspection.scope?.provenance ?? "No layout"}
            {artifact
              ? ` · ${artifact.name}${artifact.compiler ? ` · ${artifact.compiler}` : ""}`
              : ""}
          </Text>
          {declaration &&
            (declaration.contract || declaration.astId !== undefined) && (
              <Text mt={1} color="text.secondary">
                Declaration {declaration.contract ?? declaration.label}
                {declaration.astId !== undefined
                  ? ` · AST ${declaration.astId}`
                  : ""}
              </Text>
            )}
          {inspection.scope?.provenance === "manual" && (
            <Text>Manual layout · unverified</Text>
          )}
          {lines.map((line, index) => (
            <Text key={index} mt={2} fontFamily="mono">
              {line}
            </Text>
          ))}
          {error && <Text mt={2}>{error}</Text>}
        </Box>
      )}
    </Box>
  );
}
