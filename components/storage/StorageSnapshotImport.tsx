"use client";
import { useRef, useState } from "react";
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Text,
  Textarea,
} from "@chakra-ui/react";
import {
  importStorageSnapshot,
  type ImportedStorageSnapshot,
} from "@/lib/storage/export";
import { StorageViews, previewValue, type StorageRow } from "./StorageViews";
import { slotHex } from "@/lib/storage/model";

export function StorageSnapshotImport() {
  const [open, setOpen] = useState(false);
  const request = useRef(0);
  const [source, setSource] = useState("");
  const [snapshot, setSnapshot] = useState<ImportedStorageSnapshot>();
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<StorageRow>();
  const [error, setError] = useState("");
  function load(text: string) {
    request.current++;
    setSnapshot(undefined);
    setSelected(undefined);
    setError("");
    setPage(0);
    try {
      setSnapshot(importStorageSnapshot(text));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Snapshot could not be imported."
      );
    }
  }
  const rows =
    snapshot?.entries
      .slice(page * 50, page * 50 + 50)
      .map((entry, index) => ({ ...entry, id: `import:${page}:${index}` })) ??
    [];
  return (
    <Box borderTopWidth="1px" borderColor="whiteAlpha.200" pt={4}>
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Import snapshot
      </Button>
      {open && (
        <Box mt={3}>
          <FormControl>
            <FormLabel fontSize="sm">Snapshot JSON file</FormLabel>
            <Input
              type="file"
              accept=".json,application/json"
              size="sm"
              p={1}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const task = ++request.current;
                if (file.size > 8 * 1024 * 1024) {
                  setSnapshot(undefined);
                  setError("Snapshot exceeds 8 MiB.");
                  return;
                }
                try {
                  const text = await file.text();
                  if (task === request.current) load(text);
                } catch {
                  if (task === request.current)
                    setError("The snapshot file could not be read.");
                }
              }}
            />
          </FormControl>
          <FormControl mt={3}>
            <FormLabel fontSize="sm">Or paste exported snapshot JSON</FormLabel>
            <Textarea
              value={source}
              onChange={(e) => setSource(e.target.value)}
              fontFamily="mono"
              fontSize="xs"
              rows={4}
            />
          </FormControl>
          <Button mt={2} size="sm" onClick={() => load(source)}>
            Review snapshot
          </Button>
          {error && (
            <Alert status="error" mt={3}>
              <AlertIcon />
              {error}
            </Alert>
          )}
          {snapshot && (
            <Box mt={3}>
              <Text fontSize="sm">Imported snapshot · offline, unverified</Text>

              <Text
                mt={2}
                fontSize="xs"
                fontFamily="mono"
                overflowWrap="anywhere"
              >
                Chain {snapshot.chainId} · {snapshot.storageAddress} · block{" "}
                {snapshot.block.number} · {snapshot.block.hash}
              </Text>
              {snapshot.code && (
                <Text
                  mt={1}
                  fontSize="xs"
                  fontFamily="mono"
                  overflowWrap="anywhere"
                >
                  Claimed code {snapshot.code.address} ·{" "}
                  {snapshot.code.runtimeHash}
                </Text>
              )}
              <Box mt={3}>
                <StorageViews
                  view="table"
                  layout={snapshot.scope?.layout}
                  rows={rows}
                  selected={selected?.id}
                  onSelect={setSelected}
                />
              </Box>
              {snapshot.entries.length > 50 && (
                <HStack mt={2}>
                  <Button
                    size="xs"
                    isDisabled={page === 0}
                    onClick={() => {
                      setPage(page - 1);
                      setSelected(undefined);
                    }}
                  >
                    Previous imported entries
                  </Button>
                  <Text fontSize="xs">
                    Page {page + 1} of {Math.ceil(snapshot.entries.length / 50)}
                  </Text>
                  <Button
                    size="xs"
                    isDisabled={(page + 1) * 50 >= snapshot.entries.length}
                    onClick={() => {
                      setPage(page + 1);
                      setSelected(undefined);
                    }}
                  >
                    Next imported entries
                  </Button>
                </HStack>
              )}
              {selected && (
                <Box
                  mt={3}
                  fontSize="xs"
                  fontFamily="mono"
                  overflowWrap="anywhere"
                >
                  <Text>
                    {selected.location.label} ·{" "}
                    {slotHex(selected.location.slot)} · byte{" "}
                    {selected.location.offset}
                  </Text>
                  <Text mt={1}>{previewValue(selected)}</Text>
                  {selected.value?.raw && (
                    <Text mt={1}>{selected.value.raw}</Text>
                  )}
                </Box>
              )}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}
