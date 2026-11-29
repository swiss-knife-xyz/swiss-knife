"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Input,
  Badge,
  Icon,
  Link,
  SimpleGrid,
  Text,
  Tooltip,
} from "@chakra-ui/react";
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { detectStorageValueFormat } from "@/lib/storage/valueFormat";
import { StorageContractLabels } from "./StorageContractLabels";
import {
  useTransactionDecoding,
  changeKey,
  pendingDecoding,
} from "./useTransactionDecoding";
import { StorageRawValue } from "./StorageRawValue";
import { StorageTransactionSkeleton } from "./StorageTransactionSkeleton";
import { NetworkSelect } from "@/components/NetworkSelect";
import { parseTransactionExplorerUrl } from "@/lib/contractExplorerInput";
import { parseTraceInput } from "@/lib/tracer/input";
import type { StorageTransactionInput } from "@/lib/storage/share";
import { useCustomChains } from "@/lib/customChains/store";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import {
  fetchStorageTransaction,
  fetchStorageJournal,
  fetchStoragePrestate,
} from "@/lib/storage/transactionBrowser";
import type { StorageJournal } from "@/lib/storage/journal";
import type {
  StorageTransactionDocument,
  StorageSlotChange,
  StoragePrestateWitness,
} from "@/lib/storage/transaction";
import type { StorageIndexedEvidence } from "@/lib/storage/historyModel";
import { getPath } from "@/utils";
const StorageJournalView = dynamic(
  () => import("./StorageJournalView").then((m) => m.StorageJournalView),
  {
    loading: () => <StorageTransactionSkeleton />,
  }
);

const StorageTransactionDecoded = dynamic(
  () =>
    import("./StorageTransactionDecoded").then(
      (m) => m.StorageTransactionDecoded
    ),
  { loading: () => <StorageTransactionSkeleton compact /> }
);
function SlotDecodingDots() {
  return (
    <Tooltip label="Decoding…" hasArrow openDelay={150}>
      <Box
        as="span"
        role="status"
        aria-label="Decoding slot"
        display="inline-flex"
        alignItems="center"
        gap="3px"
        ml={2}
        px={1}
        py={1}
        verticalAlign="middle"
        flexShrink={0}
        sx={{
          "@keyframes storage-decoding-bounce": {
            "0%, 60%, 100%": { transform: "translateY(0)", opacity: 0.45 },
            "30%": { transform: "translateY(-3px)", opacity: 1 },
          },
          "@media (prefers-reduced-motion: reduce)": {
            "& > span": { animation: "none" },
          },
        }}
      >
        {[0, 1, 2].map((i) => (
          <Box
            as="span"
            key={i}
            aria-hidden="true"
            boxSize="3px"
            borderRadius="full"
            bg="blue.300"
            animation="storage-decoding-bounce 1s ease-in-out infinite"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </Box>
    </Tooltip>
  );
}

/** Separate from callTracer: fetching/failed storage evidence never replaces or
 * invalidates a successful call tree. Data is scoped to the saved RPC revision. */
export function StorageTransaction({
  chainId,
  transactionHash,
  initialEvidence,
  standalone = false,
  autoLoad = false,
  onResolved,
}: {
  chainId: number;
  transactionHash?: string;
  initialEvidence?: StorageIndexedEvidence;
  standalone?: boolean;
  autoLoad?: boolean;
  onResolved?: (input: StorageTransactionInput) => void;
}) {
  const saved = useCustomChains();
  const [hash, setHash] = useState(transactionHash ?? "");
  const [inputChainId, setInputChainId] = useState(chainId);
  const currentChainId = standalone ? inputChainId : chainId;
  const [document, setDocument] = useState<
    StorageTransactionDocument | undefined
  >(initialEvidence?.document);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [journal, setJournal] = useState<StorageJournal | undefined>(
    initialEvidence?.journal
  );
  const [journalError, setJournalError] = useState("");
  const [journalLoading, setJournalLoading] = useState(false);
  const [selectedChange, setSelectedChange] = useState<StorageSlotChange>();
  const witness = useRef<StoragePrestateWitness | undefined>(undefined);
  const witnessDocument = useRef(document);
  witnessDocument.current = document;
  const witnessPending = useRef<
    | { signal: AbortSignal; promise: Promise<StoragePrestateWitness> }
    | undefined
  >(undefined);
  const getWitness = useCallback(
    async (signal: AbortSignal) => {
      signal.throwIfAborted();
      if (!document || witnessDocument.current !== document)
        throw new DOMException("Transaction changed.", "AbortError");
      if (
        witness.current?.transactionHash === document.transactionHash &&
        witness.current.chainId === document.chainId &&
        witness.current.blockHash === document.block.hash
      )
        return witness.current;
      if (!document) throw Error("No transaction loaded.");
      if (!witnessPending.current || witnessPending.current.signal.aborted) {
        const promise = fetchStoragePrestate(document, signal).then(
          (result) => {
            signal.throwIfAborted();
            if (witnessDocument.current !== document)
              throw new DOMException("Transaction changed.", "AbortError");
            witness.current = result;
            return result;
          }
        );
        witnessPending.current = { signal, promise };
      }
      const result = await witnessPending.current.promise;
      signal.throwIfAborted();
      return result;
    },
    [document]
  );
  const decodedRows = useTransactionDecoding(
    document,
    journal,
    page,
    getWitness
  );
  const active = useRef<AbortController | undefined>(undefined);
  const resetEvidence = useCallback(() => {
    active.current?.abort();
    setSelectedChange(undefined);
    witness.current = undefined;
    witnessPending.current = undefined;
    setDocument(undefined);
    setJournal(undefined);
    setJournalError("");
    setJournalLoading(false);
    setError("");
    setLoading(false);
    setPage(0);
  }, []);
  const load = useCallback(
    async (input: string, network: number) => {
      resetEvidence();
      const controller = new AbortController();
      active.current = controller;
      setLoading(true);
      try {
        const parsed = parseTraceInput(input, network);
        setHash(parsed.hash);
        if (standalone) setInputChainId(parsed.chainId);
        onResolved?.(parsed);
        const result = await fetchStorageTransaction(
          parsed.chainId,
          parsed.hash,
          controller.signal
        );
        if (!controller.signal.aborted) setDocument(result);
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Storage tracing failed.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [onResolved, resetEvidence, standalone]
  );
  useEffect(() => {
    resetEvidence();
    setDocument(initialEvidence?.document);
    setJournal(initialEvidence?.journal);
    setInputChainId(chainId);
    setHash(transactionHash ?? "");
    if (saved.ready && autoLoad && transactionHash)
      void load(transactionHash, chainId);
    return () => active.current?.abort();
  }, [
    chainId,
    transactionHash,
    saved.ready,
    initialEvidence,
    autoLoad,
    load,
    resetEvidence,
  ]);
  const resultsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (standalone && loading) {
      resultsRef.current?.scrollIntoView?.({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [standalone, loading]);
  const revision = useRef(saved.revision);
  useEffect(() => {
    if (revision.current !== saved.revision) {
      revision.current = saved.revision;
      resetEvidence();
    }
  }, [saved.revision, resetEvidence]);
  async function loadJournal() {
    if (!document) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setJournalError("");
    setJournalLoading(true);
    try {
      const result = await fetchStorageJournal(document, controller.signal);
      if (!controller.signal.aborted) setJournal(result);
    } catch (e) {
      if (!controller.signal.aborted)
        setJournalError(
          e instanceof Error ? e.message : "Detailed evidence unavailable."
        );
    } finally {
      if (!controller.signal.aborted) setJournalLoading(false);
    }
  }
  return (
    <Box
      border={standalone ? undefined : "1px solid"}
      borderColor="whiteAlpha.200"
      borderRadius="md"
      p={standalone ? 0 : 4}
      mt={standalone ? 0 : 4}
      minW={0}
    >
      {!standalone && <Heading size="sm">Transaction storage changes</Heading>}

      <Box
        as="form"
        mt={standalone ? 0 : 3}
        w="full"
        maxW={standalone ? "1040px" : undefined}
        mx={standalone ? "auto" : undefined}
        px={standalone ? { base: 4, md: 5 } : undefined}
        pb={standalone ? { base: 4, md: 5 } : undefined}
        borderWidth={standalone ? "1px" : undefined}
        borderColor="border.default"
        borderTop={standalone ? "0" : undefined}
        borderBottomRadius={standalone ? "lg" : undefined}
        bg={standalone ? "bg.subtle" : undefined}
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          void load(hash, currentChainId);
        }}
      >
        <Box
          display={standalone ? "grid" : "flex"}
          gridTemplateColumns={{
            base: "minmax(0,1fr)",
            md: "minmax(0,1fr) 210px auto",
          }}
          alignItems="end"
          gap={3}
          flexWrap="wrap"
        >
          {(standalone || !transactionHash) && (
            <FormControl minW={0} flex="1 1 300px">
              {standalone && (
                <FormLabel fontSize="xs">
                  Transaction hash or explorer URL
                </FormLabel>
              )}
              <Input
                aria-label="Transaction hash or explorer URL"
                placeholder="0x… or explorer URL"
                value={hash}
                isDisabled={!saved.ready}
                fontFamily="mono"
                fontSize="sm"
                onPaste={(e) => {
                  if (!saved.ready) return;
                  const parsed = parseTransactionExplorerUrl(
                    e.clipboardData.getData("text")
                  );
                  if (!parsed) return;
                  e.preventDefault();
                  void load(parsed.hash, parsed.chainId);
                }}
                onChange={(e) => {
                  resetEvidence();
                  const value = e.target.value;
                  const parsed = parseTransactionExplorerUrl(value);
                  setHash(parsed?.hash ?? value);
                  if (standalone && parsed) setInputChainId(parsed.chainId);
                }}
              />
            </FormControl>
          )}
          {standalone && (
            <FormControl minW={0}>
              <FormLabel fontSize="xs">Network</FormLabel>
              <NetworkSelect
                ariaLabel="Transaction network"
                chainId={inputChainId}
                onChange={(id) => {
                  resetEvidence();
                  setInputChainId(id);
                }}
              />
            </FormControl>
          )}
          <HStack>
            <Button
              type="submit"
              size="sm"
              h={standalone ? "40px" : undefined}
              w={standalone ? { base: "full", md: "auto" } : undefined}
              bg={standalone ? "primary.500" : undefined}
              color={standalone ? "white" : undefined}
              _hover={standalone ? { bg: "primary.600" } : undefined}
              isLoading={loading}
              isDisabled={!saved.ready || !hash.trim()}
            >
              Load storage changes
            </Button>
            {loading && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  active.current?.abort();
                  setLoading(false);
                }}
              >
                Cancel
              </Button>
            )}
          </HStack>
        </Box>
      </Box>
      {error && (
        <Alert status="warning" mt={3}>
          <AlertIcon />
          <Text fontSize="sm" role="alert">
            {error}
          </Text>
        </Alert>
      )}
      <Box ref={resultsRef} scrollMarginTop="24px" minW={0}>
        {loading && <StorageTransactionSkeleton />}
        {document && !loading && (
          <Box mt={6} minW={0}>
            <Box
              bg="bg.subtle"
              borderWidth="1px"
              borderColor="border.default"
              borderRadius="lg"
              p={{ base: 4, md: 5 }}
              mb={5}
            >
              <HStack
                justify="space-between"
                align="start"
                flexDirection={{ base: "column", md: "row" }}
                gap={4}
              >
                <SimpleGrid
                  columns={3}
                  gap={{ base: 4, md: 8 }}
                  flex={1}
                  w="full"
                  minW={0}
                >
                  <Box>
                    <Text fontSize="xs" color="text.secondary" mb={2}>
                      Block
                    </Text>
                    <Text fontFamily="mono" fontSize="sm">
                      {Number(document.block.number).toLocaleString("en-US")}
                    </Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="text.secondary" mb={2}>
                      Status
                    </Text>
                    <Badge
                      color={
                        document.status === "success" ? "green.300" : "red.300"
                      }
                      bg={
                        document.status === "success" ? "green.900" : "red.900"
                      }
                      colorScheme={
                        document.status === "success" ? "green" : "red"
                      }
                      textTransform="none"
                    >
                      {document.status === "success" ? "Succeeded" : "Reverted"}
                    </Badge>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="text.secondary" mb={2}>
                      Storage changes
                    </Text>
                    <Text fontSize="sm">
                      {document.changes.length} changed slots
                    </Text>
                  </Box>
                </SimpleGrid>
                <Button
                  as="a"
                  size="sm"
                  variant="outline"
                  rightIcon={<ArrowUpRight size={14} />}
                  href={`${getPath("trace")}?chainId=${document.chainId}&tx=${document.transactionHash}`}
                >
                  Open call trace
                </Button>
              </HStack>
            </Box>
            {!document.changes.length && (
              <Box
                p={6}
                borderWidth="1px"
                borderColor="border.default"
                borderRadius="lg"
              >
                <Text fontSize="sm" color="text.secondary">
                  No committed storage changes.
                </Text>
              </Box>
            )}
            {Array.from(
              new Set(
                document.changes
                  .slice(page * 50, (page + 1) * 50)
                  .map((change) => change.address)
              )
            ).map((address) => (
              <Box
                key={address}
                borderWidth="1px"
                borderColor="border.default"
                borderRadius="lg"
                overflow="hidden"
                mb={4}
                minW={0}
              >
                <Box bg="bg.subtle" px={4} py={3}>
                  <HStack mb={2} spacing={2} flexWrap="wrap">
                    <Text fontSize="xs" color="text.secondary">
                      Contract
                    </Text>
                    <StorageContractLabels
                      address={address}
                      chainId={document.chainId}
                    />
                  </HStack>
                  <HStack minW={0} spacing={1}>
                    <Link
                      color="blue.200"
                      fontFamily="mono"
                      fontSize="sm"
                      overflowWrap="anywhere"
                      minW={0}
                      href={`${getPath("storage")}?chainId=${document.chainId}&address=${address}&block=${document.block.number}`}
                    >
                      {address}
                      <Icon
                        as={ArrowUpRight}
                        boxSize={3.5}
                        ml={1}
                        verticalAlign="middle"
                        aria-hidden="true"
                      />
                    </Link>
                    <CopyToClipboard
                      textToCopy={address}
                      size="xs"
                      flexShrink={0}
                    />
                  </HStack>
                </Box>
                {document.changes
                  .slice(page * 50, (page + 1) * 50)
                  .filter((change) => change.address === address)
                  .map((change) => {
                    const decoded =
                      decodedRows[changeKey(change)] ?? pendingDecoding;
                    const labels = [
                      ...new Set(
                        [
                          ...(decoded.before?.fields ?? []),
                          ...(decoded.after?.fields ?? []),
                        ].map((field) => field.label)
                      ),
                    ];
                    const name = labels.join(" · ");
                    const decodedSuccessfully =
                      !!name && !decoded.loading && !decoded.error;
                    const expanded =
                      !decodedSuccessfully &&
                      selectedChange?.address === change.address &&
                      selectedChange?.slot === change.slot;
                    const beforeFormat = detectStorageValueFormat(
                      change.before
                    );
                    const afterFormat = detectStorageValueFormat(change.after);
                    // Keep zero in the other side's format so comparisons remain readable.
                    const zeroFormat =
                      BigInt(change.before) === 0n ? afterFormat : beforeFormat;
                    const shortSlot =
                      BigInt(change.slot) < 10000n
                        ? BigInt(change.slot).toString()
                        : change.slot;
                    return (
                      <Box
                        key={change.slot}
                        borderTopWidth="1px"
                        borderColor={expanded ? "blue.400" : "border.default"}
                        p={4}
                        minW={0}
                      >
                        <HStack
                          justify="space-between"
                          align="start"
                          mb={4}
                          spacing={2}
                        >
                          {decodedSuccessfully ? (
                            <Text
                              fontFamily="mono"
                              fontSize="sm"
                              overflowWrap="anywhere"
                              minW={0}
                              py={1}
                            >
                              {name}
                            </Text>
                          ) : (
                            <Button
                              variant="ghost"
                              size="xs"
                              h="auto"
                              py={1}
                              px={0}
                              whiteSpace="normal"
                              textAlign="left"
                              justifyContent="start"
                              minW={0}
                              color={expanded ? "blue.200" : "text.primary"}
                              aria-label={`Storage details for slot ${change.address}:${change.slot}`}
                              aria-expanded={expanded}
                              leftIcon={
                                expanded ? (
                                  <ChevronDown size={14} />
                                ) : (
                                  <ChevronRight size={14} />
                                )
                              }
                              onClick={() =>
                                setSelectedChange(expanded ? undefined : change)
                              }
                            >
                              <Text
                                fontFamily="mono"
                                fontSize={name ? "sm" : "xs"}
                                overflowWrap="anywhere"
                                minW={0}
                              >
                                {name || `Slot ${shortSlot}`}
                                {!name && decoded.loading && (
                                  <SlotDecodingDots />
                                )}
                              </Text>
                            </Button>
                          )}
                          <CopyToClipboard
                            textToCopy={change.slot}
                            size="xs"
                            aria-label="Copy slot"
                            flexShrink={0}
                          />
                        </HStack>
                        {name && (
                          <Text
                            fontFamily="mono"
                            fontSize="xs"
                            color="text.secondary"
                            overflowWrap="anywhere"
                            mt={-3}
                            mb={4}
                          >
                            Slot {shortSlot}
                            {decoded.loading && <SlotDecodingDots />}
                          </Text>
                        )}
                        <SimpleGrid
                          columns={{ base: 1, md: 2 }}
                          gap={4}
                          minW={0}
                        >
                          {(
                            [
                              ["Before", change.before],
                              ["After", change.after],
                            ] as const
                          ).map(([label, value]) => (
                            <Box
                              key={label}
                              bg="bg.subtle"
                              borderRadius="md"
                              p={3}
                              minW={0}
                            >
                              <Text
                                fontSize="xs"
                                color={
                                  label === "Before" ? "red.300" : "green.300"
                                }
                                mb={2}
                              >
                                {label}
                              </Text>
                              <StorageRawValue
                                value={value}
                                defaultFormat={
                                  BigInt(value) === 0n ? zeroFormat : undefined
                                }
                                chainId={document.chainId}
                                compact
                                label={`${label} slot ${change.slot}`}
                              />
                            </Box>
                          ))}
                        </SimpleGrid>
                        {expanded && (
                          <StorageTransactionDecoded
                            key={`${document.transactionHash}:${document.block.hash}:${change.address}:${change.slot}`}
                            document={document}
                            change={change}
                            journal={journal}
                            getWitness={getWitness}
                            decoded={decoded}
                          />
                        )}
                      </Box>
                    );
                  })}
              </Box>
            ))}
            {document.changes.length > 50 && (
              <HStack justify="space-between" mt={4}>
                <Text fontSize="xs" color="text.secondary">
                  Page {page + 1} of {Math.ceil(document.changes.length / 50)}
                </Text>
                <HStack>
                  <Button
                    size="xs"
                    variant="outline"
                    leftIcon={<ArrowLeft size={12} />}
                    isDisabled={!page}
                    onClick={() => {
                      setPage((p) => p - 1);
                      setSelectedChange(undefined);
                    }}
                  >
                    Previous
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    rightIcon={<ArrowRight size={12} />}
                    isDisabled={(page + 1) * 50 >= document.changes.length}
                    onClick={() => {
                      setPage((p) => p + 1);
                      setSelectedChange(undefined);
                    }}
                  >
                    Next
                  </Button>
                </HStack>
              </HStack>
            )}
            <Box as="details" mt={4} fontSize="xs" color="text.secondary">
              <Text
                as="summary"
                cursor="pointer"
                _hover={{ color: "text.primary" }}
              >
                Advanced settings
              </Text>
              <Box mt={3}>
                {!!document.warnings.length && (
                  <Box mt={3}>
                    <Text mb={1}>Trace notes:</Text>
                    {document.warnings.map((warning) => (
                      <Text key={warning} mt={1}>
                        {warning}
                      </Text>
                    ))}
                  </Box>
                )}
                <HStack mt={3} flexWrap="wrap" gap={2}>
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={journalLoading}
                    onClick={() => void loadJournal()}
                  >
                    Load ordered writes and preimages
                  </Button>
                  {journalLoading && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        active.current?.abort();
                        setJournalLoading(false);
                      }}
                    >
                      Cancel details
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const url = URL.createObjectURL(
                        new Blob(
                          [
                            JSON.stringify(
                              {
                                ...document,
                                ...(journal ? { journal } : {}),
                                ...(witness.current
                                  ? { witness: witness.current }
                                  : {}),
                              },
                              null,
                              2
                            ),
                          ],
                          {
                            type: "application/json",
                          }
                        )
                      );
                      const link = window.document.createElement("a");
                      link.href = url;
                      link.download = `storage-${document.transactionHash}.json`;
                      link.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                  >
                    Export changes
                  </Button>
                </HStack>
                {journalLoading && <StorageTransactionSkeleton />}
                {journalError && (
                  <Text mt={2} fontSize="xs" role="alert" color="orange.200">
                    {journalError}
                  </Text>
                )}
                {journal && (
                  <StorageJournalView
                    key={journal.transactionHash}
                    journal={journal}
                    chainId={document.chainId}
                  />
                )}
              </Box>
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  );
}
