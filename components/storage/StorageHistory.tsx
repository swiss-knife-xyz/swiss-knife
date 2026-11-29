"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Box,
  Button,
  Checkbox,
  Heading,
  HStack,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
} from "@chakra-ui/react";
import { slotHex } from "@/lib/storage/model";
import {
  fetchStorageHistory,
  verifyIndexedHistory,
} from "@/lib/storage/historyBrowser";
import type {
  StorageHistoryChange,
  StorageHistoryCoverage,
  StorageHistoryPage,
  StorageObservedPreimage,
  StorageIndexedEvidence,
} from "@/lib/storage/historyModel";
const StorageTransaction = dynamic(
  () => import("./StorageTransaction").then((m) => m.StorageTransaction),
  { loading: () => <Text fontSize="sm">Loading indexed transaction…</Text> }
);
export function StorageHistory({
  chainId,
  address,
  slot,
  label,
  onSlot,
  onPath,
}: {
  chainId: number;
  address: string;
  slot?: bigint;
  label?: string;
  onSlot(slot: string): void;
  onPath(
    path: unknown,
    scope: string,
    codeHash: string,
    slot: string
  ): Promise<void>;
}) {
  const [coverage, setCoverage] = useState<StorageHistoryCoverage>();
  const [changes, setChanges] = useState<StorageHistoryChange[]>([]);
  const [preimages, setPreimages] = useState<StorageObservedPreimage[]>([]);
  const [mode, setMode] = useState<"changes" | "preimages">("changes");
  const [attempts, setAttempts] = useState(false);
  const [next, setNext] = useState<string>();
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const [evidence, setEvidence] = useState<StorageIndexedEvidence>();
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    active.current?.abort();
    setCoverage(undefined);
    setChanges([]);
    setPreimages([]);
    setNext(undefined);
    setError("");
    setLoading(false);
    setEvidence(undefined);
    setCursors([undefined]);
    return () => active.current?.abort();
  }, [chainId, address, slot]);
  async function load(
    kind: "changes" | "preimages",
    cursor?: string,
    history: (string | undefined)[] = [undefined]
  ) {
    if (kind === "changes" && slot === undefined) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    setEvidence(undefined);
    setCoverage(undefined);
    setChanges([]);
    setPreimages([]);
    setNext(undefined);
    setMode(kind);
    try {
      const page = await fetchStorageHistory<
        StorageHistoryPage<StorageHistoryChange | StorageObservedPreimage>
      >(
        {
          chainId,
          address,
          kind,
          slot: kind === "changes" ? slotHex(slot!) : undefined,
          cursor,
          attempts: attempts ? "1" : "0",
        },
        controller.signal
      );
      await verifyIndexedHistory(
        page.coverage,
        chainId,
        address,
        page.items.map((row) => row.block),
        controller.signal
      );
      controller.signal.throwIfAborted();
      setCoverage(page.coverage);
      setMode(kind);
      setCursors(history);
      setNext(page.nextCursor);
      setChanges(
        kind === "changes" ? (page.items as StorageHistoryChange[]) : []
      );
      setPreimages(
        kind === "preimages" ? (page.items as StorageObservedPreimage[]) : []
      );
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "History unavailable.");
        setChanges([]);
        setPreimages([]);
        setNext(undefined);
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  async function transaction(hash: string) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    setEvidence(undefined);
    try {
      const stored = await fetchStorageHistory<
        StorageIndexedEvidence & { coverage: StorageHistoryCoverage }
      >({ chainId, address, kind: "evidence", tx: hash }, controller.signal);
      if (
        stored.document.chainId !== chainId ||
        stored.document.transactionHash !== hash
      )
        throw new Error("Indexed transaction identity mismatch.");
      await verifyIndexedHistory(
        stored.coverage,
        chainId,
        address,
        [stored.document.block],
        controller.signal
      );
      controller.signal.throwIfAborted();
      setEvidence(stored);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error ? e.message : "Indexed transaction unavailable."
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  return (
    <Box p={4} mt={4} borderWidth="1px" borderRadius="md" minW={0}>
      <Heading size="sm">Indexed storage history</Heading>

      <HStack mt={3} flexWrap="wrap">
        <Button
          size="sm"
          isDisabled={slot === undefined}
          isLoading={loading && mode === "changes"}
          onClick={() => void load("changes")}
        >
          Load selected slot history
        </Button>
        <Button
          size="sm"
          variant="outline"
          isLoading={loading && mode === "preimages"}
          onClick={() => void load("preimages")}
        >
          Browse discovered keys
        </Button>
        {loading && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              active.current?.abort();
              setLoading(false);
            }}
          >
            Cancel history
          </Button>
        )}
      </HStack>
      {slot !== undefined && (
        <Text mt={2} fontSize="xs" overflowWrap="anywhere">
          {label ?? "Raw slot"} · {slotHex(slot)}
        </Text>
      )}
      <Checkbox
        mt={3}
        size="sm"
        isChecked={attempts}
        onChange={(e) => {
          setAttempts(e.target.checked);
          setPreimages([]);
          setNext(undefined);
        }}
      >
        Include rolled-back observations
      </Checkbox>
      {error && (
        <Text role="alert" mt={3} fontSize="sm" color="orange.200">
          {error}
        </Text>
      )}
      {coverage && (
        <Box mt={3}>
          <Text fontSize="sm">
            Source: {coverage.sourceLabel} · {coverage.blocks} indexed blocks ·{" "}
            {coverage.detailedBlocks} with write details
          </Text>
          <Text fontSize="xs" color="text.secondary" mt={1}>
            Confirmations: {coverage.confirmations} · Checked:{" "}
            {coverage.lastCheckedAt ?? "—"}
          </Text>
          {!coverage.ranges.length && (
            <Text fontSize="sm" mt={2}>
              No completed backfill range yet.
            </Text>
          )}
          <HStack mt={2} flexWrap="wrap">
            {coverage.ranges.map((range) => (
              <Text
                key={range.from}
                fontSize="xs"
                borderWidth="1px"
                px={2}
                py={1}
                borderRadius="sm"
              >
                {range.from}–{range.to}
              </Text>
            ))}
          </HStack>
          {coverage.rangesTruncated && (
            <Text fontSize="xs">
              Only the first 100 coverage ranges are shown.
            </Text>
          )}
          {coverage.job && (
            <Text fontSize="xs" mt={2}>
              Backfill {coverage.job.from}–{coverage.job.to}:{" "}
              {coverage.job.status}; next block {coverage.job.next}.{" "}
              {coverage.job.error}
            </Text>
          )}
          {mode === "changes" && (
            <Box overflowX="auto" mt={3}>
              <Table size="sm">
                <Thead>
                  <Tr>
                    <Th>Block / transaction</Th>
                    <Th>Before</Th>
                    <Th>After</Th>
                    <Th>Details</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {changes.map((row) => (
                    <Tr key={row.transactionHash}>
                      <Td fontSize="xs">
                        <Text>
                          {row.block.number} · index {row.transactionIndex}
                        </Text>
                        <Button
                          fontFamily="mono"
                          size="xs"
                          variant="link"
                          onClick={() => void transaction(row.transactionHash)}
                        >
                          {row.transactionHash}
                        </Button>
                      </Td>
                      <Td fontFamily="mono" fontSize="xs">
                        {row.before}
                      </Td>
                      <Td fontFamily="mono" fontSize="xs">
                        {row.after}
                      </Td>
                      <Td fontSize="xs">{row.details}</Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
              {!changes.length && (
                <Text fontSize="sm" mt={2}>
                  No changes in the indexed range.
                </Text>
              )}
            </Box>
          )}
          {mode === "preimages" && (
            <Box mt={3}>
              {preimages.map((row) => (
                <Box
                  key={`${row.transactionHash}:${row.order}`}
                  mt={3}
                  p={3}
                  borderWidth="1px"
                  borderRadius="sm"
                  minW={0}
                >
                  <HStack flexWrap="wrap">
                    <Text fontSize="xs">
                      Block {row.block.number} · order {row.order} ·{" "}
                      {row.rolledBack ? "rolled back" : "retained execution"}
                    </Text>
                    <Button
                      size="xs"
                      variant="link"
                      onClick={() => void transaction(row.transactionHash)}
                    >
                      View indexed transaction
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => onSlot(row.hash)}
                    >
                      Inspect physical slot
                    </Button>
                  </HStack>
                  <Text
                    fontFamily="mono"
                    fontSize="xs"
                    mt={2}
                    overflowWrap="anywhere"
                  >
                    {row.hash}
                  </Text>
                  {row.interpretations.length ? (
                    row.interpretations.map((item, i) => (
                      <Box key={i} mt={2}>
                        <Text fontSize="sm" overflowWrap="anywhere">
                          {item.label}
                        </Text>
                        <Text fontSize="xs" color="text.secondary">
                          {item.scope} · {item.provenance} · code{" "}
                          {item.codeAddress}
                        </Text>
                        <Button
                          mt={1}
                          size="xs"
                          variant="link"
                          onClick={() =>
                            void onPath(
                              item.path,
                              item.scope,
                              item.codeHash,
                              item.slot
                            )
                          }
                        >
                          Inspect typed path at the selected snapshot
                        </Button>
                      </Box>
                    ))
                  ) : (
                    <Text fontSize="xs" mt={2}>
                      Unknown key
                    </Text>
                  )}
                  <Box as="details" mt={2}>
                    <Text as="summary" fontSize="xs" cursor="pointer">
                      Raw hashing input
                    </Text>
                    <Text
                      fontFamily="mono"
                      fontSize="xs"
                      overflowWrap="anywhere"
                    >
                      {row.input}
                    </Text>
                  </Box>
                </Box>
              ))}
              {!preimages.length && (
                <Text mt={2} fontSize="sm">
                  No observed keys in the indexed range.
                </Text>
              )}
            </Box>
          )}
          <HStack mt={3}>
            <Button
              size="xs"
              isDisabled={cursors.length <= 1 || loading}
              onClick={() => {
                const previous = cursors.slice(0, -1);
                void load(mode, previous.at(-1), previous);
              }}
            >
              Previous history page
            </Button>
            <Text fontSize="xs">Page {cursors.length}</Text>
            <Button
              size="xs"
              isDisabled={!next || loading}
              onClick={() => void load(mode, next, [...cursors, next])}
            >
              Next history page
            </Button>
          </HStack>
        </Box>
      )}
      {evidence && (
        <StorageTransaction
          key={evidence.document.transactionHash}
          chainId={chainId}
          transactionHash={evidence.document.transactionHash}
          initialEvidence={evidence}
        />
      )}
    </Box>
  );
}
