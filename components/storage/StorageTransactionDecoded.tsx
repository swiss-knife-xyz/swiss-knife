"use client";
import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Heading,
  Badge,
  Input,
  Select,
  SimpleGrid,
  Text,
  Textarea,
} from "@chakra-ui/react";
import type { TransactionDecoding } from "./useTransactionDecoding";
import { StorageTransactionSkeleton } from "./StorageTransactionSkeleton";
import { ParamValue } from "@/components/decodedParams/ParamValue";
import {
  decodeTransactionSide,
  type TransactionDecodedSide,
} from "@/lib/storage/transactionDecode";
import {
  resolveStorageLayout,
  discoverStorageNamespaces,
} from "@/lib/storage/layout";
import { importStorageLayout } from "@/lib/storage/schema";
import {
  uint256,
  type LayoutArtifact,
  type StorageValue,
} from "@/lib/storage/model";
import type {
  StoragePrestateWitness,
  StorageTransactionDocument,
  StorageSlotChange,
} from "@/lib/storage/transaction";
import type { StorageJournal } from "@/lib/storage/journal";

export function StorageTransactionDecoded({
  document,
  change,
  journal,
  getWitness,
  decoded,
}: {
  document: StorageTransactionDocument;
  change: StorageSlotChange;
  journal?: StorageJournal;
  getWitness(signal: AbortSignal): Promise<StoragePrestateWitness>;
  decoded?: TransactionDecoding;
}) {
  const [before, setBefore] = useState<TransactionDecodedSide>(),
    [after, setAfter] = useState<TransactionDecodedSide>();
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [manual, setManual] = useState(""),
    [root, setRoot] = useState("0"),
    [side, setSide] = useState<"before" | "after">("before");
  const active = useRef<AbortController | undefined>(undefined);
  const witness = useRef<StoragePrestateWitness | undefined>(undefined);
  const decodeRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    if (decoded) {
      setBefore(decoded.before);
      setAfter(decoded.after);
      setLoading(decoded.loading);
      setError(decoded.error ?? "");
    } else void decodeRef.current();
    return () => active.current?.abort();
  }, [document, change, journal, decoded]);
  async function decode(manualMode = false) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    const cache = new Map<string, Promise<LayoutArtifact>>();
    const layoutResolver = (
      address: `0x${string}`,
      runtime: `0x${string}`,
      signal: AbortSignal
    ) => {
      const key = `${address}:${runtime}`;
      let value = cache.get(key);
      if (!value) {
        value = resolveStorageLayout({
          chainId: document.chainId,
          address,
          runtime,
          signal,
        }).then(async (artifact) => {
          if (
            artifact.scopes.some((scope) => scope.layout.storage.length) ||
            artifact.notes?.some(
              (note) =>
                note.startsWith("No standard ERC-7201") ||
                note.startsWith("Namespace roots come from")
            )
          )
            return artifact;
          try {
            return await discoverStorageNamespaces(artifact, signal);
          } catch {
            signal.throwIfAborted();
            return artifact;
          }
        });
        cache.set(key, value);
      }
      return value;
    };
    const options = () => ({
      document,
      change,
      journal,
      witness: witness.current,
      signal: controller.signal,
      layoutResolver,
    });
    try {
      if (manualMode) {
        const result = await decodeTransactionSide({
          ...options(),
          side,
          manualScopes: [
            {
              id: "manual",
              label: "Manual",
              root: uint256(root).toString(),
              layout: importStorageLayout(manual),
              provenance: "manual",
            },
          ],
        });
        controller.signal.throwIfAborted();
        if (side === "before") setBefore(result);
        else setAfter(result);
        return;
      }
      let results = await Promise.all([
        decodeTransactionSide({ ...options(), side: "before" }),
        decodeTransactionSide({ ...options(), side: "after" }),
      ]);
      controller.signal.throwIfAborted();
      setBefore(results[0]);
      setAfter(results[1]);
      if (results.some((result) => result.needsWitness) && !witness.current) {
        witness.current = await getWitness(controller.signal);
        results = await Promise.all([
          decodeTransactionSide({ ...options(), side: "before" }),
          decodeTransactionSide({ ...options(), side: "after" }),
        ]);
        controller.signal.throwIfAborted();
        setBefore(results[0]);
        setAfter(results[1]);
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : "Transaction decoding is unavailable."
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  decodeRef.current = () => decode();
  function value(result: StorageValue | undefined) {
    if (!result) return <Text fontSize="xs">Unavailable</Text>;
    if (result.value === undefined)
      return (
        <Text fontSize="xs">
          {result.kind}
          {result.length !== undefined ? ` · ${result.length} items/bytes` : ""}
        </Text>
      );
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
        chainId={document.chainId}
        resolveAddressMetadata={false}
        rawUnitLabel="Raw"
      />
    );
  }
  return (
    <Box
      mt={4}
      pt={4}
      borderTopWidth="1px"
      borderColor="border.default"
      minW={0}
    >
      {error && (
        <Text role="alert" fontSize="xs" color="orange.200" mt={2}>
          {error}
        </Text>
      )}
      {loading && <StorageTransactionSkeleton compact />}
      {!loading && (before?.fields.length || after?.fields.length) ? (
        <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={4} mt={3}>
          {([before, after] as const).map((result, index) => (
            <Box key={index} minW={0}>
              <Heading size="xs" color={index ? "green.300" : "red.300"}>
                {index ? "After transaction" : "Before transaction"}
              </Heading>
              {result?.fields.map((field, i) => (
                <Box key={i} mt={3}>
                  <Box
                    display="flex"
                    alignItems="center"
                    gap={2}
                    flexWrap="wrap"
                  >
                    <Text fontSize="sm" overflowWrap="anywhere">
                      {field.label}
                    </Text>
                    <Badge fontFamily="mono" textTransform="none">
                      {field.type}
                    </Badge>
                  </Box>
                  <Box mt={2}>{value(field.value)}</Box>
                  {field.unavailable && (
                    <Text fontSize="xs">{field.unavailable}</Text>
                  )}
                </Box>
              ))}
            </Box>
          ))}
        </SimpleGrid>
      ) : null}
      {!loading &&
        !error &&
        !before?.fields.length &&
        !after?.fields.length && (
          <Text fontSize="xs" color="text.secondary">
            No matching layout for this slot.
          </Text>
        )}
      <Box as="details" mt={3} fontSize="xs" color="text.secondary">
        <Text as="summary" cursor="pointer">
          Storage details
        </Text>
        {([before, after] as const).map(
          (result, index) =>
            result && (
              <Box key={index} mt={3}>
                <Text
                  fontWeight="medium"
                  color={index ? "green.300" : "red.300"}
                >
                  {index ? "After" : "Before"}
                </Text>
                {result.contexts.map((context) => (
                  <Text key={context.address} mt={1} overflowWrap="anywhere">
                    {context.role}: {context.address}
                  </Text>
                ))}
                {result.fields.map((field, i) => (
                  <Text key={i} mt={1} overflowWrap="anywhere">
                    {field.label}: byte {field.offset} · {field.provenance} ·{" "}
                    {field.scope}
                  </Text>
                ))}
                {result.notes.map((note) => (
                  <Text key={note} mt={1}>
                    {note}
                  </Text>
                ))}
              </Box>
            )
        )}
        <Box as="details" mt={3}>
          <Text as="summary" cursor="pointer" fontSize="sm">
            Manual boundary interpretation
          </Text>
          <Select
            mt={2}
            size="sm"
            aria-label="Manual transaction side"
            value={side}
            onChange={(e) => setSide(e.target.value as "before" | "after")}
          >
            <option value="before">Before transaction</option>
            <option value="after">After transaction</option>
          </Select>
          <Textarea
            mt={2}
            size="sm"
            aria-label="Transaction layout JSON"
            placeholder="Compiler storageLayout JSON"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
          />
          <Input
            mt={2}
            size="sm"
            aria-label="Transaction layout root"
            value={root}
            onChange={(e) => setRoot(e.target.value)}
          />
          <Button
            mt={2}
            size="xs"
            isLoading={loading}
            onClick={() => void decode(true)}
          >
            Apply manual boundary layout
          </Button>
          <Text fontSize="xs" mt={2}>
            Manual layout · unverified
          </Text>
        </Box>
      </Box>
    </Box>
  );
}
