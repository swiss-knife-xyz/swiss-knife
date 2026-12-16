"use client";
import { useEffect, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  ChevronDown,
  ChevronRight,
  Database,
  ExternalLink,
  Search,
} from "lucide-react";
import { chainIdToImage } from "@/data/networks";
import { getPath } from "@/utils";
import subdomains from "@/subdomains";
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Icon,
  IconButton,
  Image,
  Link,
  Input,
  InputGroup,
  InputRightElement,
  Select,
  SimpleGrid,
  Text,
  VStack,
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
} from "@chakra-ui/react";
import { Layout } from "@/components/Layout";
import { NetworkSelect } from "@/components/NetworkSelect";
import { AddressBookButton } from "@/components/AddressBook/AddressBookButton";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import { StorageRawValue } from "@/components/storage/StorageRawValue";
import { parseContractExplorerUrl } from "@/lib/contractExplorerInput";
import { StorageQueryResult } from "@/components/storage/StorageQueryResult";
import { StorageLookupForm } from "@/components/storage/StorageLookupForm";
import { ParamValue } from "@/components/decodedParams/ParamValue";
import { StorageRawControls } from "@/components/storage/StorageRawControls";
import { slotHex } from "@/lib/storage/model";
import { useStorageInspector } from "@/components/storage/useStorageInspector";
import { StorageViews, previewValue } from "@/components/storage/StorageViews";
import { StorageSnapshotSettings } from "@/components/storage/StorageSnapshotSettings";
import { StorageLocationDetails } from "@/components/storage/StorageLocationDetails";
import { StorageComparison } from "@/components/storage/StorageComparison";
import { StorageComparisonInputs } from "@/components/storage/StorageComparisonInputs";
import { StorageExamplePreview } from "@/components/storage/StorageExamplePreview";
import { storageExamples } from "@/lib/storage/exampleLayouts";
import { StorageTableSkeleton } from "@/components/storage/StorageTableSkeleton";
import { StorageMapSkeleton } from "@/components/storage/StorageMapSkeleton";
const StorageTransaction = dynamic(() =>
  import("@/components/storage/StorageTransaction").then(
    (m) => m.StorageTransaction
  )
);
const StorageHistory = dynamic(
  () =>
    import("@/components/storage/StorageHistory").then((m) => m.StorageHistory),
  { loading: () => <Text fontSize="sm">Loading history controls…</Text> }
);
export default function StoragePage({
  historyEnabled = false,
}: {
  historyEnabled?: boolean;
}) {
  const {
    ready,
    mode,
    changeMode,
    transactionInput,
    transactionAutoLoad,
    updateTransactionUrl,
    chainId,
    setChainId,
    address,
    setAddress,
    block,
    setBlock,
    clearSnapshot,
    targetMode,
    setTargetMode,
    targetTime,
    setTargetTime,
    compareBlock,
    setCompareBlock,
    compareMode,
    setCompareMode,
    compareTime,
    setCompareTime,
    comparison,
    compareSelection,
    view,
    setView,
    rawTab,
    setRawTab,
    inspection,
    examplePreview,
    rows,
    selected,
    queryResult,
    search,
    setSearch,
    appliedSearch,
    declarationPage,
    loadDeclarations,
    children,
    childrenStart,
    browseArray,
    expandBytes,
    setRawSlot,
    setRawEnd,
    rawRows,
    error,
    notice,
    loading,
    busy,
    rawLoading,
    inspect,
    choose,
    navigate,
    explore,
    rawRead,
    openObservedPath,
    chooseScope,
    discoverNamespaces,
    loadProxyLayout,
    availableScopes,
    activeArtifact,
  } = useStorageInspector();
  const [detailsFor, setDetailsFor] = useState<string>();
  const storageDetailsId = useId();
  const selectedDetailsRef = useRef<HTMLDivElement>(null);
  const selectedId = selected?.id;
  const previousSelection = useRef<string | undefined>(undefined);
  useEffect(() => {
    const selectionChanged = previousSelection.current !== selectedId;
    previousSelection.current = selectedId;
    if (!selectedId || (!selectionChanged && detailsFor !== selectedId)) return;
    const frame = requestAnimationFrame(() => {
      selectedDetailsRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "start",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedId, detailsFor]);
  const resultsAnchor = useRef<HTMLDivElement>(null);
  const scrollToResults = useRef(false);
  useEffect(() => {
    if (!scrollToResults.current) return;
    const frame = requestAnimationFrame(() => {
      resultsAnchor.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "start",
      });
      if (!loading) scrollToResults.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, examplePreview]);
  const selectedType =
    inspection?.scope && selected
      ? inspection.scope.layout.types[selected.location.type]
      : undefined;
  const rootVariableName =
    selected?.location.declaration !== undefined
      ? (inspection?.scope?.layout.storage[selected.location.declaration]
          ?.label ?? "variable")
      : "variable";
  const displayed = (view === "raw" ? rawRows : rows).filter((row) =>
    row.location.label.toLowerCase().includes(search.toLowerCase())
  );
  const declarationCount =
    inspection?.scope?.layout.storage.filter((d) =>
      d.label.toLowerCase().includes(appliedSearch.toLowerCase())
    ).length ?? 0;
  const expandedRow = selected
    ? (displayed.find((row) => row.id === selected.id) ??
      displayed.find(
        (row) =>
          selected.location.declaration !== undefined &&
          row.location.declaration === selected.location.declaration
      ))
    : undefined;
  const selectedDetails = inspection && selected && (
    <VStack
      ref={expandedRow ? undefined : selectedDetailsRef}
      scrollMarginTop="24px"
      align="stretch"
      spacing={3}
    >
      {selected && (
        <Box
          p={4}
          bg="bg.subtle"
          borderWidth="1px"
          borderColor="blue.700"
          borderRadius="md"
        >
          <HStack justify="space-between" align="start" mb={4}>
            <Box minW={0}>
              <HStack flexWrap="wrap" spacing={2} mb={2}>
                <Heading size="sm" overflowWrap="anywhere">
                  {selected.location.label}
                </Heading>
                <Text
                  fontSize="xs"
                  fontFamily="mono"
                  color="blue.200"
                  bg="whiteAlpha.100"
                  px={2}
                  py={0.5}
                  borderRadius="md"
                >
                  {selectedType?.label ?? selected.value?.type ?? "bytes32"}
                </Text>
              </HStack>
              <HStack
                spacing={3}
                flexWrap="wrap"
                fontSize="xs"
                color="text.secondary"
              >
                <Text title={slotHex(selected.location.slot)}>
                  Slot{" "}
                  {selected.location.slot < 10000n
                    ? selected.location.slot.toString()
                    : `0x…${selected.location.slot.toString(16).slice(-8)}`}
                </Text>
                <Text>Byte offset {selected.location.offset}</Text>
                <Button
                  size="xs"
                  variant="link"
                  fontWeight="normal"
                  color="text.secondary"
                  leftIcon={
                    <Icon
                      as={
                        detailsFor === selected.id ? ChevronDown : ChevronRight
                      }
                      boxSize={3}
                    />
                  }
                  aria-expanded={detailsFor === selected.id}
                  aria-controls={storageDetailsId}
                  onClick={() =>
                    setDetailsFor(
                      detailsFor === selected.id ? undefined : selected.id
                    )
                  }
                >
                  Storage details
                </Button>
              </HStack>
            </Box>
            <Button size="xs" variant="ghost" onClick={() => choose()}>
              Close
            </Button>
          </HStack>
          {detailsFor === selected.id && (
            <Box id={storageDetailsId}>
              <VStack align="stretch" spacing={3} mb={4}>
                <Box>
                  <Text fontSize="xs" color="text.secondary" mb={1}>
                    Slot address
                  </Text>
                  <HStack spacing={2}>
                    <Text
                      fontFamily="mono"
                      fontSize="xs"
                      overflowWrap="anywhere"
                      minW={0}
                    >
                      {slotHex(selected.location.slot)}
                    </Text>
                    <CopyToClipboard
                      textToCopy={slotHex(selected.location.slot)}
                      size="xs"
                      flexShrink={0}
                      aria-label="Copy slot address"
                    />
                  </HStack>
                </Box>
                {selected.value?.raw && (
                  <Box>
                    <Text fontSize="xs" color="text.secondary" mb={1}>
                      Raw storage word (hex)
                    </Text>
                    <HStack spacing={2}>
                      <Text
                        fontFamily="mono"
                        fontSize="xs"
                        overflowWrap="anywhere"
                        minW={0}
                      >
                        {selected.value.raw}
                      </Text>
                      <CopyToClipboard
                        textToCopy={selected.value.raw}
                        size="xs"
                        flexShrink={0}
                        aria-label="Copy raw storage word"
                      />
                    </HStack>
                  </Box>
                )}
                <StorageLocationDetails
                  key={`${inspection.scope?.id}:${selected.id}`}
                  inspection={inspection}
                  location={selected.location}
                />
              </VStack>
            </Box>
          )}
          {selected.location.path.length > 0 && (
            <HStack mb={3} flexWrap="wrap">
              <Button
                size="xs"
                variant="outline"
                leftIcon={<ArrowLeft size={13} aria-hidden="true" />}
                isLoading={busy}
                onClick={() =>
                  void navigate(selected.location.path.slice(0, -1))
                }
              >
                {selected.location.path.length === 1
                  ? `Back to ${rootVariableName}`
                  : "Back one level"}
              </Button>
              {selected.location.path.length > 1 && (
                <Button
                  size="xs"
                  variant="ghost"
                  leftIcon={<ArrowUpToLine size={13} aria-hidden="true" />}
                  isDisabled={busy}
                  onClick={() => void navigate([])}
                >
                  Back to {rootVariableName}
                </Button>
              )}
            </HStack>
          )}
          {(selected.error ||
            !["mapping", "array", "struct"].includes(
              selected.value?.kind ?? ""
            )) && (
            <Box bg="bg.muted" p={3} borderRadius="md">
              <Text fontSize="xs" color="text.secondary" mb={2}>
                {selectedType?.encoding === "mapping"
                  ? "Mapping"
                  : selected.value?.kind === "array"
                    ? "Array"
                    : selectedType?.members
                      ? "Struct"
                      : "Value"}
              </Text>
              {selected.error ? (
                <Text color="red.300">{selected.error}</Text>
              ) : view === "raw" && selected.value?.raw ? (
                <StorageRawValue
                  value={selected.value.raw}
                  chainId={inspection.session.identity.chainId}
                  label="Selected slot value"
                />
              ) : selected.value?.value !== undefined ? (
                <ParamValue
                  arg={{
                    name: selected.location.label,
                    baseType: selected.value.type.startsWith("contract ")
                      ? "address"
                      : selected.value.type,
                    type: selected.value.type,
                    rawValue: String(selected.value.value),
                    value: String(selected.value.value),
                  }}
                  chainId={inspection.session.identity.chainId}
                  resolveAddressMetadata={false}
                  rawUnitLabel="Integer"
                />
              ) : (
                <Text fontFamily="mono" overflowWrap="anywhere">
                  {previewValue(selected)}
                </Text>
              )}
            </Box>
          )}
          {selected.value?.warning && (
            <Text fontSize="xs" mt={2}>
              {selected.value.warning}
            </Text>
          )}
          {selected.value?.truncated && (
            <HStack mt={2}>
              <Button
                size="xs"
                variant="outline"
                isLoading={busy}
                onClick={() => void expandBytes()}
              >
                Load up to 64 KiB
              </Button>
            </HStack>
          )}
          {selectedType?.members && (
            <HStack mt={3} flexWrap="wrap">
              {selectedType.members.map((m, index) => (
                <Button
                  key={index}
                  size="sm"
                  variant="outline"
                  isDisabled={busy}
                  onClick={() => void explore({ kind: "member", index })}
                >
                  {m.label}
                </Button>
              ))}
            </HStack>
          )}
          {selected.value?.kind === "array" && (
            <Box mt={3}>
              <HStack>
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={busy || selected.value.length === 0n}
                  onClick={() => void browseArray(0n)}
                >
                  Browse array items
                </Button>
                {children.length > 0 && (
                  <>
                    <Button
                      size="xs"
                      variant="ghost"
                      isDisabled={busy || childrenStart === 0n}
                      onClick={() =>
                        void browseArray(
                          childrenStart > 50n ? childrenStart - 50n : 0n
                        )
                      }
                    >
                      Previous items
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      isDisabled={
                        busy ||
                        childrenStart + 50n >= (selected.value.length ?? 0n)
                      }
                      onClick={() => void browseArray(childrenStart + 50n)}
                    >
                      Next items
                    </Button>
                  </>
                )}
              </HStack>
              {children.length > 0 && (
                <Box mt={3}>
                  <StorageViews
                    view="table"
                    layout={inspection.scope?.layout}
                    rows={children}
                    onSelect={choose}
                  />
                </Box>
              )}
            </Box>
          )}
          {inspection.scope && (
            <StorageLookupForm
              key={`${inspection.scope.id}:${selected.id}`}
              layout={inspection.scope.layout}
              typeId={selected.location.type}
              depth={selected.location.path.length}
              chainId={chainId}
              loading={busy}
              onQuery={(steps, continues) =>
                void navigate([...selected.location.path, ...steps], !continues)
              }
            />
          )}
          {queryResult && (
            <StorageQueryResult
              row={queryResult}
              inspection={inspection}
              loading={busy}
              onExpand={() => void expandBytes(queryResult)}
            />
          )}
          <Box
            as="details"
            key={`compare:${selected.id}`}
            mt={3}
            borderTopWidth="1px"
            borderColor="border.default"
            pt={3}
          >
            <Text
              as="summary"
              fontSize="xs"
              color="text.secondary"
              cursor="pointer"
              _hover={{ color: "text.primary" }}
            >
              Compare at another block
            </Text>
            <Box mt={3}>
              <StorageComparisonInputs
                mode={compareMode}
                onModeChange={setCompareMode}
                block={compareBlock}
                onBlockChange={setCompareBlock}
                time={compareTime}
                onTimeChange={setCompareTime}
                loading={busy}
                onCompare={() => void compareSelection(queryResult ?? selected)}
              />
              {comparison && (
                <Box mt={3}>
                  <StorageComparison comparison={comparison} />
                </Box>
              )}
            </Box>
          </Box>
        </Box>
      )}
    </VStack>
  );
  return (
    <Layout allowSticky maxW="container.xl">
      <VStack align="stretch" spacing={6} pb={12}>
        <HStack
          as={Link}
          href={getPath(subdomains.STORAGE.base)}
          alignSelf="center"
          spacing={3}
          mt={2}
          mb={2}
          _hover={{ textDecoration: "none" }}
        >
          <Icon as={Database} color="blue.300" boxSize={7} />
          <Heading as="h1" fontSize={{ base: "2xl", md: "3xl" }}>
            Storage Explorer
          </Heading>
        </HStack>
        {error && (
          <Alert status="error" borderRadius="md">
            <AlertIcon />
            <Text overflowWrap="anywhere">{error}</Text>
          </Alert>
        )}
        <Tabs
          w="full"
          index={mode === "contract" ? 0 : 1}
          onChange={(index) =>
            changeMode(index === 0 ? "contract" : "transaction")
          }
        >
          <Box
            w="full"
            maxW="1040px"
            mx="auto"
            p={{ base: 4, md: 5 }}
            pb={4}
            bg="bg.subtle"
            borderWidth="1px"
            borderColor="border.default"
            borderBottom="0"
            borderTopRadius="lg"
          >
            <HStack justify="space-between" spacing={2}>
              <TabList borderBottom="0">
                <Tab px={3} py={2} fontSize="sm">
                  Contract
                </Tab>
                <Tab px={3} py={2} fontSize="sm">
                  Transaction
                </Tab>
              </TabList>
              {mode === "contract" && (
                <StorageSnapshotSettings
                  mode={targetMode}
                  onModeChange={setTargetMode}
                  block={block}
                  onBlockChange={setBlock}
                  time={targetTime}
                  onTimeChange={setTargetTime}
                  onClear={clearSnapshot}
                  loading={loading}
                />
              )}
            </HStack>
          </Box>
          <TabPanels>
            <TabPanel p={0}>
              <VStack align="stretch" spacing={6}>
                <Box
                  as="form"
                  w="full"
                  maxW="1040px"
                  mx="auto"
                  px={{ base: 4, md: 5 }}
                  pb={{ base: 4, md: 5 }}
                  borderWidth="1px"
                  borderColor="border.default"
                  borderTop="0"
                  borderBottomRadius="lg"
                  bg="bg.subtle"
                  onSubmit={(e: React.FormEvent) => {
                    e.preventDefault();
                    scrollToResults.current = true;
                    void inspect();
                  }}
                >
                  <Box
                    display="grid"
                    gridTemplateColumns={{
                      base: "minmax(0,1fr)",
                      md: "minmax(0,1fr) 210px auto",
                    }}
                    gap={3}
                    alignItems="end"
                  >
                    <FormControl minW={0}>
                      <HStack justify="space-between" mb={2} h="18px">
                        <FormLabel fontSize="xs" mb={0}>
                          Contract address
                        </FormLabel>
                        <AddressBookButton
                          onSelect={setAddress}
                          isDisabled={!ready}
                        />
                      </HStack>
                      <Input
                        value={address}
                        isDisabled={!ready}
                        onChange={(e) => setAddress(e.target.value)}
                        onPaste={(e) => {
                          if (!ready) return;
                          const parsed = parseContractExplorerUrl(
                            e.clipboardData.getData("text")
                          );
                          if (!parsed) return;
                          e.preventDefault();
                          setAddress(parsed.address);
                          setChainId(parsed.chainId);
                          scrollToResults.current = true;
                          void inspect({ ...parsed, view, rawTab });
                        }}
                        placeholder="0x... or explorer URL"
                        autoComplete="off"
                        spellCheck={false}
                        fontFamily="mono"
                        fontSize="sm"
                      />
                    </FormControl>
                    <FormControl minW={0}>
                      <FormLabel fontSize="xs">Network</FormLabel>
                      <NetworkSelect chainId={chainId} onChange={setChainId} />
                    </FormControl>
                    <Button
                      type="submit"
                      h="40px"
                      bg="primary.500"
                      color="white"
                      _hover={{ bg: "primary.600" }}
                      isLoading={loading}
                      isDisabled={!ready || !address.trim()}
                    >
                      Inspect storage
                    </Button>
                  </Box>
                </Box>
                {!inspection && !loading && !address.trim() && (
                  <Box
                    as="section"
                    aria-labelledby="storage-examples-heading"
                    w="full"
                    maxW="920px"
                    mx="auto"
                    mt={{ base: 2, md: 4 }}
                  >
                    <Text
                      as="h2"
                      id="storage-examples-heading"
                      fontSize="20px"
                      fontWeight="semibold"
                      color="text.secondary"
                      mb={3}
                    >
                      Examples
                    </Text>
                    <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
                      {storageExamples.map((example) => (
                        <Link
                          key={example.address}
                          href={`${getPath(subdomains.STORAGE.base)}?chainId=1&address=${example.address}&view=map`}
                          onClick={(e) => {
                            if (
                              !ready ||
                              e.button !== 0 ||
                              e.metaKey ||
                              e.ctrlKey ||
                              e.shiftKey ||
                              e.altKey
                            )
                              return;
                            e.preventDefault();
                            setAddress(example.address);
                            setChainId(1);
                            setBlock("");
                            setTargetMode("block");
                            setTargetTime("");
                            setView("map");
                            scrollToResults.current = true;
                            void inspect(
                              {
                                chainId: 1,
                                address: example.address,
                                block: "",
                                view: "map",
                              },
                              true
                            );
                          }}
                          aria-label={`Inspect ${example.title}`}
                          display="flex"
                          flexDirection="column"
                          gap={4}
                          minW={0}
                          minH="112px"
                          p={5}
                          borderWidth="1px"
                          borderColor="whiteAlpha.200"
                          borderRadius="lg"
                          bg="whiteAlpha.50"
                          _hover={{
                            textDecoration: "none",
                            borderColor: "primary.400",
                            bg: "whiteAlpha.100",
                          }}
                          _focusVisible={{
                            outline: "2px solid",
                            outlineColor: "primary.400",
                            outlineOffset: "2px",
                          }}
                        >
                          <Text
                            fontSize="lg"
                            lineHeight="24px"
                            fontWeight="semibold"
                            color="text.primary"
                          >
                            {example.title}
                          </Text>
                          <HStack justify="space-between" mt="auto" w="full">
                            <HStack spacing={1.5}>
                              <Image
                                src={chainIdToImage[1]}
                                alt=""
                                boxSize={3.5}
                                flexShrink={0}
                              />
                              <Text fontSize="xs" color="text.secondary">
                                Ethereum
                              </Text>
                            </HStack>
                            <Icon
                              as={ArrowRight}
                              boxSize={4}
                              color="blue.400"
                              aria-hidden
                            />
                          </HStack>
                        </Link>
                      ))}
                    </SimpleGrid>
                  </Box>
                )}

                {(loading || !inspection) && examplePreview ? (
                  <Box ref={resultsAnchor} scrollMarginTop="24px">
                    <StorageExamplePreview artifact={examplePreview} />
                  </Box>
                ) : loading && view === "raw" ? (
                  <Box ref={resultsAnchor} scrollMarginTop="24px" mt={6}>
                    <StorageTableSkeleton />
                  </Box>
                ) : loading ? (
                  <StorageMapSkeleton mapRef={resultsAnchor} />
                ) : null}
                {inspection && !loading && (
                  <>
                    <Box
                      mt={6}
                      mb={4}
                      px={{ base: 4, md: 5 }}
                      py={4}
                      bg="bg.subtle"
                      borderWidth="1px"
                      borderColor="border.default"
                      borderRadius="lg"
                    >
                      <Box
                        display="grid"
                        gridTemplateAreas={{
                          base: '"contract block" "address address"',
                          md: '"contract address block"',
                        }}
                        gridTemplateColumns={{
                          base: "minmax(0,1fr) auto",
                          md: "minmax(120px,1fr) minmax(0,3fr) auto",
                        }}
                        gap={{ base: 4, md: 6 }}
                        alignItems="start"
                      >
                        <Box gridArea="contract" minW={0}>
                          <Text fontSize="xs" color="text.secondary" mb={2}>
                            Contract name
                          </Text>
                          <Heading size="sm" overflowWrap="anywhere">
                            {activeArtifact?.name ?? "Unknown"}
                          </Heading>
                        </Box>
                        <VStack
                          gridArea="address"
                          align="stretch"
                          spacing={3}
                          minW={0}
                        >
                          {[
                            ["Storage address", inspection.code.storageAddress],
                            ...(inspection.code.codeAddress !==
                            inspection.code.storageAddress
                              ? [
                                  [
                                    "Implementation address",
                                    inspection.code.codeAddress,
                                  ],
                                ]
                              : []),
                          ].map(([label, value]) => (
                            <Box key={label} minW={0}>
                              <Text fontSize="xs" color="text.secondary" mb={1}>
                                {label}
                              </Text>
                              <HStack spacing={1} minW={0}>
                                <Text
                                  fontSize="sm"
                                  fontFamily="mono"
                                  overflowWrap="anywhere"
                                  minW={0}
                                >
                                  {value}
                                </Text>
                                <CopyToClipboard
                                  textToCopy={value}
                                  size="xs"
                                  flexShrink={0}
                                  aria-label={`Copy ${label.toLowerCase()}`}
                                />
                              </HStack>
                            </Box>
                          ))}
                        </VStack>
                        <Box gridArea="block" textAlign="right">
                          <Text fontSize="xs" color="text.secondary" mb={2}>
                            Snapshot block
                          </Text>
                          <Text fontFamily="mono" fontSize="sm">
                            {inspection.session.identity.block.number.toLocaleString(
                              "en-US"
                            )}
                          </Text>
                        </Box>
                      </Box>
                    </Box>
                    <HStack justify="space-between" flexWrap="wrap" spacing={3}>
                      <HStack>
                        {(["map", "table", "raw"] as const).map((tab) => (
                          <Button
                            key={tab}
                            size="sm"
                            variant={view === tab ? "solid" : "ghost"}
                            onClick={() => setView(tab)}
                            isDisabled={tab !== "raw" && !inspection.scope}
                            aria-pressed={view === tab}
                          >
                            {tab[0].toUpperCase() + tab.slice(1)}
                          </Button>
                        ))}
                      </HStack>
                      <InputGroup size="sm" w={{ base: "full", md: "280px" }}>
                        <Input
                          h="36px"
                          pr={10}
                          borderRadius="md"
                          bg="bg.subtle"
                          borderColor="border.default"
                          fontSize="sm"
                          aria-label="Filter variable names"
                          placeholder="Search variables"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (
                              e.key === "Enter" &&
                              inspection.scope &&
                              view !== "raw"
                            )
                              void loadDeclarations(0, search);
                          }}
                        />
                        <InputRightElement h="36px" w="36px">
                          {inspection.scope && view !== "raw" ? (
                            <IconButton
                              aria-label="Search variables"
                              icon={<Search size={16} aria-hidden="true" />}
                              size="xs"
                              h="28px"
                              w="28px"
                              borderRadius="sm"
                              color="text.secondary"
                              _hover={{
                                bg: "whiteAlpha.100",
                                color: "text.primary",
                              }}
                              isLoading={busy}
                              variant="ghost"
                              onClick={() => void loadDeclarations(0, search)}
                            />
                          ) : (
                            <Icon
                              as={Search}
                              boxSize={4}
                              color="text.secondary"
                              aria-hidden="true"
                            />
                          )}
                        </InputRightElement>
                      </InputGroup>
                    </HStack>
                    {availableScopes.length +
                      (inspection.scope?.provenance === "manual" ? 1 : 0) >
                      1 && (
                      <FormControl maxW="400px">
                        <FormLabel fontSize="xs">Storage scope</FormLabel>
                        <Select
                          size="sm"
                          value={inspection.scope?.id ?? "root"}
                          onChange={(e) => void chooseScope(e.target.value)}
                          isDisabled={busy}
                        >
                          {inspection.scope?.provenance === "manual" && (
                            <option value="manual">Manual scope</option>
                          )}
                          {availableScopes.map((scope) => (
                            <option key={scope.id} value={scope.id}>
                              {scope.label}
                            </option>
                          ))}
                        </Select>
                      </FormControl>
                    )}
                    {inspection.code.hops.length > 0 &&
                      !inspection.ownerArtifact && (
                        <Box>
                          <Button
                            size="sm"
                            variant="outline"
                            isLoading={busy}
                            isDisabled={loading}
                            onClick={() => void loadProxyLayout()}
                          >
                            Load proxy&apos;s own layout
                          </Button>
                        </Box>
                      )}
                    {view === "raw" && (
                      <StorageRawControls
                        key={`${inspection.session.identity.address}:${inspection.session.identity.block.hash}`}
                        tab={rawTab}
                        onTabChange={setRawTab}
                        chainId={inspection.session.identity.chainId}
                        loading={busy}
                        onRead={(input) => void rawRead(input)}
                      />
                    )}
                    <Box
                      ref={resultsAnchor}
                      scrollMarginTop="24px"
                      aria-label="Storage map results"
                    >
                      {inspection.scope?.provenance === "inferred" &&
                        view !== "raw" && (
                          <Box
                            role="note"
                            display="flex"
                            alignItems="center"
                            gap={3}
                            mb={3}
                            px={3}
                            py={2}
                            borderRadius="md"
                            bg="rgba(237, 137, 54, 0.09)"
                            fontSize="sm"
                          >
                            <Box>
                              <Text
                                as="span"
                                fontWeight="semibold"
                                color="orange.300"
                              >
                                Inferred from bytecode · Unverified
                              </Text>
                              {inspection.inferred?.truncated && (
                                <Text as="span" ml={2} color="text.secondary">
                                  Analysis stopped early.
                                </Text>
                              )}
                            </Box>
                            <Text
                              ml="auto"
                              flexShrink={0}
                              fontSize="xs"
                              color="text.secondary"
                            >
                              Using{" "}
                              <Link
                                href="https://github.com/erratumxyz/laymark/tree/e28d74eb42fdda94a0e213bf329dcebba6dd42a9"
                                isExternal
                                color="white"
                                display="inline-flex"
                                alignItems="center"
                                gap={1}
                                _hover={{
                                  color: "white",
                                  textDecoration: "underline",
                                }}
                              >
                                Laymark
                                <ExternalLink size={12} aria-hidden="true" />
                              </Link>
                            </Text>
                          </Box>
                        )}
                      {view === "raw" && rawLoading ? (
                        <StorageTableSkeleton />
                      ) : displayed.length ? (
                        <StorageViews
                          view={view}
                          chainId={inspection.session.identity.chainId}
                          layout={inspection.scope?.layout}
                          rows={displayed}
                          selected={expandedRow?.id}
                          onSelect={(row) =>
                            choose(selected?.id === row.id ? undefined : row)
                          }
                          expanded={selectedDetails}
                          expandedRow={expandedRow?.id}
                          expandedRef={selectedDetailsRef}
                        />
                      ) : view === "raw" && rawTab === "custom" ? null : (
                        <Text color="text.secondary">
                          {view === "raw"
                            ? busy
                              ? "Loading slots…"
                              : "No slots loaded."
                            : search
                              ? "No matching variables."
                              : inspection.scope
                                ? "No declarations in this scope."
                                : "No slots loaded."}
                        </Text>
                      )}
                    </Box>
                    {inspection.scope && view !== "raw" && (
                      <HStack justify="space-between">
                        <Text fontSize="xs" color="text.secondary">
                          {declarationCount
                            ? `${declarationPage * 50 + 1}–${Math.min(declarationPage * 50 + 50, declarationCount)} of ${declarationCount} declarations`
                            : "No matching declarations"}
                        </Text>
                        <HStack>
                          <Button
                            size="xs"
                            variant="outline"
                            isDisabled={busy || declarationPage === 0}
                            leftIcon={
                              <ArrowLeft size={12} aria-hidden="true" />
                            }
                            onClick={() =>
                              void loadDeclarations(declarationPage - 1)
                            }
                          >
                            Previous
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            isDisabled={
                              busy ||
                              (declarationPage + 1) * 50 >= declarationCount
                            }
                            onClick={() =>
                              void loadDeclarations(declarationPage + 1)
                            }
                            rightIcon={
                              <ArrowRight size={12} aria-hidden="true" />
                            }
                          >
                            Next
                          </Button>
                        </HStack>
                      </HStack>
                    )}
                    {!expandedRow && selectedDetails}
                    {(inspection.artifact ||
                      inspection.ownerArtifact ||
                      notice) && (
                      <Box
                        as="details"
                        mt={4}
                        key={`advanced:${inspection.session.identity.address}`}
                      >
                        <Text
                          as="summary"
                          fontSize="xs"
                          color="text.secondary"
                          cursor="pointer"
                          _hover={{ color: "text.primary" }}
                        >
                          Advanced settings
                        </Text>
                        <HStack
                          mt={3}
                          spacing={3}
                          fontSize="xs"
                          color="text.secondary"
                        >
                          <Text>Layout source:</Text>
                          <Text
                            color={
                              inspection.scope?.provenance === "manual"
                                ? "orange.300"
                                : "text.primary"
                            }
                          >
                            {inspection.scope?.provenance === "manual"
                              ? "Manual · unverified"
                              : inspection.scope?.provenance === "sourcify"
                                ? "Sourcify"
                                : inspection.scope?.provenance === "compiler"
                                  ? "Compiler"
                                  : inspection.scope?.provenance === "inferred"
                                    ? "Inferred"
                                    : "Raw"}
                          </Text>
                        </HStack>
                        {notice && (
                          <Text
                            mt={3}
                            fontSize="xs"
                            color="text.secondary"
                            lineHeight="tall"
                          >
                            {notice}
                          </Text>
                        )}
                        {Boolean(activeArtifact?.notes?.length) && (
                          <Box mt={3} fontSize="xs" color="text.secondary">
                            <Text fontWeight="medium" mb={1}>
                              Layout notes:
                            </Text>
                            {activeArtifact?.notes?.map((note) => (
                              <Text key={note} lineHeight="tall">
                                {note}
                              </Text>
                            ))}
                          </Box>
                        )}
                        {activeArtifact && (
                          <Button
                            mt={3}
                            size="sm"
                            variant="outline"
                            isLoading={busy}
                            onClick={() => void discoverNamespaces()}
                          >
                            Discover namespaces
                          </Button>
                        )}
                      </Box>
                    )}
                  </>
                )}
                {inspection && historyEnabled && (
                  <StorageHistory
                    key={`${inspection.session.identity.address}:${inspection.session.identity.block.hash}`}
                    chainId={inspection.session.identity.chainId}
                    address={inspection.session.identity.address}
                    slot={selected?.location.slot}
                    label={selected?.location.label}
                    onSlot={(slot) => {
                      setRawSlot(slot);
                      setRawEnd("");
                      setView("raw");
                      void rawRead({ slot });
                    }}
                    onPath={openObservedPath}
                  />
                )}
              </VStack>
            </TabPanel>
            <TabPanel p={0}>
              <StorageTransaction
                standalone
                chainId={transactionInput?.chainId ?? 1}
                transactionHash={transactionInput?.hash || undefined}
                autoLoad={transactionAutoLoad}
                onResolved={updateTransactionUrl}
              />
            </TabPanel>
          </TabPanels>
        </Tabs>
      </VStack>
    </Layout>
  );
}
