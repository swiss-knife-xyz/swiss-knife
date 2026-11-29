"use client";
import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Heading,
  HStack,
  Input,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tr,
} from "@chakra-ui/react";
import { ParamValue } from "@/components/decodedParams/ParamValue";
import {
  resolveStorageLayout,
  discoverStorageNamespaces,
} from "@/lib/storage/layout";
import { importStorageLayout } from "@/lib/storage/schema";
import {
  uint256,
  type StorageValue,
  type StorageScope,
} from "@/lib/storage/model";
import {
  storageLocationsAtSlot,
  interpretStorageWord,
} from "@/lib/storage/interpret";
import { recoverObservedStoragePaths } from "@/lib/storage/preimages";
import type { JournalWrite, StorageJournal } from "@/lib/storage/journal";

type Interpretation = {
  label: string;
  provenance: string;
  before?: StorageValue;
  after?: StorageValue;
  unavailable?: string;
};
export function StorageJournalView({
  journal,
  chainId,
}: {
  journal: StorageJournal;
  chainId: number;
}) {
  const [page, setPage] = useState(0),
    [hashPage, setHashPage] = useState(0);
  const [selected, setSelected] = useState<JournalWrite>();
  const [manual, setManual] = useState(""),
    [root, setRoot] = useState("0");
  const [interpretations, setInterpretations] = useState<Interpretation[]>([]);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => active.current?.abort(), []);
  function select(write: JournalWrite) {
    active.current?.abort();
    setLoading(false);
    setError("");
    setInterpretations([]);
    setSelected(write);
  }
  async function interpret(useManual = false) {
    if (!selected) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    setInterpretations([]);
    try {
      const frame = journal.frames[selected.frame];
      if (selected.space === "transient" && !useManual)
        throw new Error("Transient slot. Import a layout to decode it.");
      let scopes: StorageScope[];
      if (useManual)
        scopes = [
          {
            id: "manual",
            label: "Manual",
            provenance: "manual",
            root: uint256(root).toString(),
            layout: importStorageLayout(manual),
          },
        ];
      else {
        if (!frame.runtime || frame.runtime === "0x")
          throw new Error("Executed code unavailable. Import a layout.");
        let artifact = await resolveStorageLayout({
          chainId,
          address: frame.code,
          runtime: frame.runtime,
          signal: controller.signal,
        });
        if (!artifact.scopes.some((s) => s.layout.storage.length))
          artifact = await discoverStorageNamespaces(
            artifact,
            controller.signal
          );
        scopes = artifact.scopes;
      }
      const results: Interpretation[] = [];
      for (const scope of scopes) {
        const paths = await recoverObservedStoragePaths(
          scope,
          journal,
          selected.address
        );
        const locations = await storageLocationsAtSlot(
          scope,
          BigInt(selected.slot),
          paths.map((p) => p.location)
        );
        for (const location of locations) {
          const before =
            selected.before === undefined
              ? undefined
              : await interpretStorageWord(
                  scope,
                  location,
                  BigInt(selected.slot),
                  selected.before
                );
          const after = await interpretStorageWord(
            scope,
            location,
            BigInt(selected.slot),
            selected.after
          );
          results.push({
            label: location.label,
            provenance: `${scope.label} · ${scope.provenance}`,
            before: before?.value,
            after: after.value,
            unavailable: before?.unavailable ?? after.unavailable,
          });
          if (results.length >= 64) break;
        }
        if (results.length >= 64) break;
      }
      controller.signal.throwIfAborted();
      setInterpretations(results);
      if (!results.length) setError("No matching variable found.");
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error ? e.message : "Write interpretation unavailable."
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  function value(result: StorageValue | undefined) {
    if (result?.value === undefined)
      return <Text fontSize="xs">Not available</Text>;
    return (
      <ParamValue
        arg={{
          name: "",
          type: result.type,
          baseType: result.type.startsWith("contract ")
            ? "address"
            : result.type,
          rawValue: String(result.value),
          value: String(result.value),
        }}
        chainId={chainId}
        resolveAddressMetadata={false}
        rawUnitLabel="Raw"
      />
    );
  }
  return (
    <Box mt={4} minW={0}>
      <Heading size="sm">Ordered write attempts</Heading>
      <Text mt={2} fontSize="sm">
        {journal.completeness === "complete" ? "Reconciled" : "Partial"} ·{" "}
        {journal.steps.toLocaleString()} opcodes · {journal.writes.length}{" "}
        writes · {journal.hashes.length} preimages
      </Text>
      {!!journal.notes.length && (
        <Box as="details" mt={2} fontSize="xs" color="text.secondary">
          <Text as="summary" cursor="pointer">
            Collection notes
          </Text>
          {journal.notes.map((note) => (
            <Text key={note} mt={2}>
              {note}
            </Text>
          ))}
        </Box>
      )}
      <Box overflowX="auto" mt={3}>
        <Table size="sm">
          <Thead>
            <Tr>
              <Th>Order / space</Th>
              <Th>Owner / slot</Th>
              <Th>Value written</Th>
              <Th>Outcome</Th>
            </Tr>
          </Thead>
          <Tbody>
            {journal.writes.slice(page * 50, (page + 1) * 50).map((write) => (
              <Tr
                key={write.order}
                bg={selected === write ? "whiteAlpha.100" : undefined}
              >
                <Td>
                  {write.order}
                  <Text fontSize="xs">{write.space}</Text>
                </Td>
                <Td fontFamily="mono" fontSize="xs">
                  <Text>{write.address}</Text>
                  <Button
                    fontFamily="mono"
                    variant="link"
                    size="xs"
                    aria-label={`Inspect write ${write.order}`}
                    onClick={() => select(write)}
                  >
                    {write.slot}
                  </Button>
                </Td>
                <Td fontFamily="mono" fontSize="xs">
                  {write.after}
                </Td>
                <Td fontSize="xs">
                  {write.outcome}
                  {write.noOp
                    ? " · no-op"
                    : write.restored
                      ? " · restored"
                      : ""}
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      </Box>
      {journal.writes.length > 50 && (
        <HStack mt={2}>
          <Button
            size="xs"
            isDisabled={!page}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous writes
          </Button>
          <Text fontSize="xs">Page {page + 1}</Text>
          <Button
            size="xs"
            isDisabled={(page + 1) * 50 >= journal.writes.length}
            onClick={() => setPage((p) => p + 1)}
          >
            Next writes
          </Button>
        </HStack>
      )}
      {selected && (
        <Box mt={3} p={3} borderWidth="1px" borderRadius="md" minW={0}>
          <Heading size="xs">
            Write {selected.order} · {selected.outcome} · {selected.space}
          </Heading>
          <Text fontSize="xs" mt={2} overflowWrap="anywhere">
            Executed code {journal.frames[selected.frame].code} · frame{" "}
            {selected.frame} · PC {selected.pc}
          </Text>
          <Text fontFamily="mono" fontSize="xs" mt={2} overflowWrap="anywhere">
            Before: {selected.before ?? "Transient prior value not collected"}
          </Text>
          <Text fontFamily="mono" fontSize="xs" overflowWrap="anywhere">
            Attempted value: {selected.after}
          </Text>
          <Button
            size="xs"
            mt={3}
            isLoading={loading}
            onClick={() => void interpret()}
          >
            Interpret using executed code
          </Button>

          <Box as="details" mt={2}>
            <Text as="summary" fontSize="xs" cursor="pointer">
              Manual layout interpretation
            </Text>
            <Textarea
              mt={2}
              size="sm"
              aria-label="Write layout JSON"
              placeholder="Compiler storageLayout JSON"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
            />
            <Input
              mt={2}
              size="sm"
              aria-label="Write layout root slot"
              value={root}
              onChange={(e) => setRoot(e.target.value)}
            />
            <Button
              mt={2}
              size="xs"
              isLoading={loading}
              onClick={() => void interpret(true)}
            >
              Apply user-supplied layout
            </Button>
          </Box>
          {error && (
            <Text mt={2} fontSize="xs" role="alert" color="orange.200">
              {error}
            </Text>
          )}
          {interpretations.map((result, i) => (
            <Box key={i} mt={3}>
              <Text fontSize="sm" overflowWrap="anywhere">
                {result.label}
              </Text>
              <Text fontSize="xs" color="text.secondary">
                {result.provenance}
              </Text>
              <HStack mt={2} align="start" flexWrap="wrap">
                <Box minW={0}>
                  <Text fontSize="xs">Before</Text>
                  {value(result.before)}
                </Box>
                <Box minW={0}>
                  <Text fontSize="xs">Attempted value</Text>
                  {value(result.after)}
                </Box>
              </HStack>
              {result.unavailable && (
                <Text fontSize="xs">{result.unavailable}</Text>
              )}
            </Box>
          ))}
        </Box>
      )}
      <Box as="details" mt={3}>
        <Text as="summary" fontSize="sm" cursor="pointer">
          Observed hashing inputs ({journal.hashes.length})
        </Text>
        {journal.hashes
          .slice(hashPage * 50, (hashPage + 1) * 50)
          .map((hash) => (
            <Box
              key={hash.order}
              mt={2}
              fontFamily="mono"
              fontSize="xs"
              overflowWrap="anywhere"
            >
              <Text>
                #{hash.order} · frame {hash.frame} ·{" "}
                {hash.rolledBack ? "rolled back" : "retained execution"}
              </Text>
              <Text>{hash.hash}</Text>
              <Text color="text.secondary">{hash.input}</Text>
            </Box>
          ))}
        {journal.hashes.length > 50 && (
          <HStack mt={2}>
            <Button
              size="xs"
              isDisabled={!hashPage}
              onClick={() => setHashPage((p) => p - 1)}
            >
              Previous hashes
            </Button>
            <Text fontSize="xs">Page {hashPage + 1}</Text>
            <Button
              size="xs"
              isDisabled={(hashPage + 1) * 50 >= journal.hashes.length}
              onClick={() => setHashPage((p) => p + 1)}
            >
              Next hashes
            </Button>
          </HStack>
        )}
      </Box>
    </Box>
  );
}
