"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import {
  Box,
  Button,
  FormControl,
  FormLabel,
  HStack,
  Input,
  SimpleGrid,
  Tabs,
  Tab,
  TabList,
  TabPanels,
  TabPanel,
  Text,
  VStack,
} from "@chakra-ui/react";
import { DarkSelect } from "@/components/DarkSelect";
import { AddressInput } from "@/components/fnParams/inputs/AddressInput";
import { AddressBookButton } from "@/components/AddressBook/AddressBookButton";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import { EIP1967Options } from "@/lib/storageSlots";
import { rawSlotQuery, type RawQueryInput } from "@/lib/storage/rawQuery";

const slotTypeOptions = [
  { value: "slot", label: "Storage slot" },
  { value: "mapping", label: "Mapping" },
  { value: "array", label: "Dynamic array" },
  { value: "range", label: "Slot range" },
  { value: "eip1967", label: "EIP-1967 proxy" },
  { value: "erc7201", label: "ERC-7201 namespace" },
];
const keyTypeOptions = [
  "uint256",
  "int256",
  "address",
  "bool",
  "bytes32",
  "bytes",
  "string",
].map((value) => ({ value, label: value }));
const booleanOptions = ["true", "false"].map((value) => ({
  value,
  label: value,
}));
const proxyOptions = EIP1967Options.map((value) => ({ value, label: value }));
const selectControl = { h: 8, minH: 8, borderRadius: "md", fontSize: "sm" };

export function StorageRawControls({
  tab,
  onTabChange,
  chainId,
  loading,
  onRead,
}: {
  tab: "table" | "custom";
  onTabChange(tab: "table" | "custom"): void;
  chainId: number;
  loading: boolean;
  onRead(input: { slot: string; end?: string; select?: boolean }): void;
}) {
  const [start, setStart] = useState(0n);
  const read = useRef(onRead);
  read.current = onRead;
  useEffect(() => {
    if (tab === "table")
      read.current({
        slot: start.toString(),
        end: (start + 15n).toString(),
        select: false,
      });
  }, [tab, start]);
  const [input, setInput] = useState<RawQueryInput>({
    mode: "slot",
    slot: "0",
    end: "15",
    keyType: "uint256",
    key: "",
    index: "0",
    proxyField: "implementation",
    namespace: "",
  });
  const [error, setError] = useState("");
  const update = (patch: Partial<RawQueryInput>) => {
    setInput((previous) => ({ ...previous, ...patch }));
    setError("");
  };
  let query: ReturnType<typeof rawSlotQuery> | undefined;
  try {
    query = rawSlotQuery(input);
  } catch {
    /* Incomplete drafts are validated on submit. */
  }
  const field = (
    label: string,
    key: "slot" | "end" | "index" | "namespace",
    placeholder?: string
  ) => (
    <FormControl>
      <FormLabel fontSize="xs">{label}</FormLabel>
      <Input
        size="sm"
        fontFamily="mono"
        value={input[key]}
        onChange={(e) => update({ [key]: e.target.value })}
        placeholder={placeholder}
        isDisabled={loading}
      />
    </FormControl>
  );
  return (
    <Box mt={4} mb={4}>
      <Tabs
        size="sm"
        index={tab === "table" ? 0 : 1}
        onChange={(index) => onTabChange(index === 0 ? "table" : "custom")}
      >
        <TabList aria-label="Raw storage view">
          <Tab>Table</Tab>
          <Tab>Custom</Tab>
        </TabList>
        <TabPanels>
          <TabPanel p={0}>
            {tab === "table" && (
              <HStack justify="space-between" mt={4} gap={3} flexWrap="wrap">
                <Text fontSize="xs" color="text.secondary">
                  Slots {start.toString()}–{(start + 15n).toString()}
                </Text>
                <HStack>
                  <Button
                    size="xs"
                    variant="outline"
                    leftIcon={<ArrowLeft size={12} />}
                    isDisabled={loading || start === 0n}
                    onClick={() => setStart(start - 16n)}
                  >
                    Previous
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    rightIcon={<ArrowRight size={12} />}
                    isDisabled={loading}
                    onClick={() => setStart(start + 16n)}
                  >
                    Next
                  </Button>
                </HStack>
              </HStack>
            )}
          </TabPanel>
          <TabPanel p={0}>
            {tab === "custom" && (
              <Box
                as="form"
                mt={4}
                p={4}
                bg="bg.subtle"
                borderWidth="1px"
                borderColor="border.default"
                borderRadius="lg"
                onSubmit={(e: React.FormEvent) => {
                  e.preventDefault();
                  try {
                    onRead({ ...rawSlotQuery(input), select: false });
                    setError("");
                  } catch (cause) {
                    setError(
                      cause instanceof Error
                        ? cause.message
                        : "Invalid storage slot."
                    );
                  }
                }}
              >
                <VStack align="stretch" spacing={4}>
                  <FormControl maxW="260px">
                    <FormLabel fontSize="xs">Slot type</FormLabel>
                    <DarkSelect
                      size="sm"
                      controlProps={selectControl}
                      ariaLabel="Slot type"
                      options={slotTypeOptions}
                      selectedOption={
                        slotTypeOptions.find(
                          (option) => option.value === input.mode
                        ) ?? null
                      }
                      setSelectedOption={(option) => {
                        if (option)
                          update({
                            mode: String(option.value) as RawQueryInput["mode"],
                          });
                      }}
                      isDisabled={loading}
                    />
                  </FormControl>
                  {["slot", "mapping", "array", "range"].includes(
                    input.mode
                  ) && (
                    <SimpleGrid
                      columns={{
                        base: 1,
                        md:
                          input.mode === "range" || input.mode === "array"
                            ? 2
                            : 1,
                      }}
                      spacing={3}
                    >
                      {field(
                        input.mode === "range"
                          ? "Start slot"
                          : input.mode === "slot"
                            ? "Storage slot"
                            : "Base slot",
                        "slot",
                        "0 or 0x…"
                      )}
                      {input.mode === "range" &&
                        field("End slot (inclusive)", "end")}
                      {input.mode === "array" &&
                        field("Element index (32-byte elements)", "index")}
                    </SimpleGrid>
                  )}
                  {input.mode === "mapping" && (
                    <>
                      <FormControl maxW="260px">
                        <FormLabel fontSize="xs">Key type</FormLabel>
                        <DarkSelect
                          size="sm"
                          controlProps={selectControl}
                          ariaLabel="Key type"
                          options={keyTypeOptions}
                          selectedOption={
                            keyTypeOptions.find(
                              (option) => option.value === input.keyType
                            ) ?? null
                          }
                          setSelectedOption={(option) => {
                            if (option)
                              update({ keyType: String(option.value) });
                          }}
                          isDisabled={loading}
                        />
                      </FormControl>
                      {input.keyType === "address" ? (
                        <AddressInput
                          chainId={chainId}
                          input={{ name: "Mapping key", type: "address" }}
                          value={input.key}
                          onChange={(e) => update({ key: e.target.value })}
                          placeholder="0x.. or name"
                          aria-label="Custom mapping key (address)"
                          isDisabled={loading}
                          labelAction={
                            <AddressBookButton
                              onSelect={(key) => update({ key })}
                              isDisabled={loading}
                            />
                          }
                          hideTags
                          hideQuickFillButtons
                        />
                      ) : (
                        <FormControl>
                          <FormLabel fontSize="xs">
                            Mapping key ({input.keyType})
                          </FormLabel>
                          {input.keyType === "bool" ? (
                            <DarkSelect
                              size="sm"
                              controlProps={selectControl}
                              ariaLabel="Mapping key (bool)"
                              options={booleanOptions}
                              selectedOption={
                                booleanOptions.find(
                                  (option) => option.value === input.key
                                ) ?? null
                              }
                              setSelectedOption={(option) =>
                                update({
                                  key: option ? String(option.value) : "",
                                })
                              }
                              placeholder="Choose a key"
                              isDisabled={loading}
                            />
                          ) : (
                            <Input
                              size="sm"
                              value={input.key}
                              onChange={(e) => update({ key: e.target.value })}
                              isDisabled={loading}
                            />
                          )}
                        </FormControl>
                      )}
                    </>
                  )}
                  {input.mode === "eip1967" && (
                    <FormControl>
                      <FormLabel fontSize="xs">Proxy field</FormLabel>
                      <DarkSelect
                        size="sm"
                        controlProps={selectControl}
                        ariaLabel="Proxy field"
                        isCreatable
                        options={proxyOptions}
                        selectedOption={{
                          value: input.proxyField,
                          label: input.proxyField,
                        }}
                        setSelectedOption={(option) =>
                          update({
                            proxyField: option ? String(option.value) : "",
                          })
                        }
                        isDisabled={loading}
                      />
                    </FormControl>
                  )}
                  {input.mode === "erc7201" &&
                    field("Namespace ID", "namespace", "example.storage.Token")}
                  {query && (
                    <Box fontSize="xs" color="text.secondary">
                      <Text mb={1}>
                        {query.end ? "Slot range" : "Resolved slot"}
                      </Text>
                      <HStack>
                        <Text
                          fontFamily="mono"
                          overflowWrap="anywhere"
                          minW={0}
                        >
                          {query.slot}
                          {query.end ? ` → ${query.end}` : ""}
                        </Text>
                        <CopyToClipboard
                          textToCopy={query.slot}
                          size="xs"
                          flexShrink={0}
                          aria-label="Copy resolved slot"
                        />
                      </HStack>
                    </Box>
                  )}
                  {error && (
                    <Text fontSize="xs" color="red.300" role="alert">
                      {error}
                    </Text>
                  )}
                  <HStack justify="center">
                    <Button
                      type="submit"
                      size="sm"
                      bg="primary.500"
                      color="white"
                      _hover={{ bg: "primary.600" }}
                      isLoading={loading}
                    >
                      Query storage
                    </Button>
                  </HStack>
                </VStack>
              </Box>
            )}
          </TabPanel>
        </TabPanels>
      </Tabs>
    </Box>
  );
}
