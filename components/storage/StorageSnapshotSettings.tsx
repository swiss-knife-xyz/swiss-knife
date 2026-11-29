"use client";
import { useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Settings } from "lucide-react";
import {
  Button,
  FormControl,
  FormLabel,
  HStack,
  Icon,
  IconButton,
  Input,
  Popover,
  PopoverBody,
  PopoverCloseButton,
  PopoverContent,
  PopoverHeader,
  PopoverTrigger,
  Portal,
  Select,
  Text,
} from "@chakra-ui/react";
const HistoricalDateTimePicker = dynamic(
  () =>
    import("@/components/fnParams/HistoricalDateTimePicker").then(
      (m) => m.HistoricalDateTimePicker
    ),
  { ssr: false }
);
export function StorageSnapshotSettings({
  mode,
  onModeChange,
  block,
  onBlockChange,
  time,
  onTimeChange,
  onClear,
  loading,
}: {
  mode: "block" | "time";
  onModeChange(value: "block" | "time"): void;
  block: string;
  onBlockChange(value: string): void;
  time: string;
  onTimeChange(value: string): void;
  onClear(): void;
  loading: boolean;
}) {
  const id = useId();
  const initialFocus = useRef<HTMLSelectElement>(null!);
  const [draftMode, setDraftMode] = useState(mode);
  const [draftBlock, setDraftBlock] = useState(block);
  const [draftTime, setDraftTime] = useState(time);
  const selected =
    mode === "time"
      ? time
        ? `${time.replace("T", " ")} UTC`
        : "Date"
      : block
        ? `Block ${block}`
        : "";
  return (
    <HStack spacing={1} minW={0}>
      {selected && (
        <Text
          fontSize="xs"
          color="blue.300"
          maxW={{ base: "110px", md: "210px" }}
          isTruncated
          title={selected}
        >
          {selected}
        </Text>
      )}
      <Popover
        isLazy
        placement="bottom-end"
        initialFocusRef={initialFocus}
        onOpen={() => {
          setDraftMode(mode);
          setDraftBlock(block);
          setDraftTime(time);
        }}
      >
        {({ onClose }) => (
          <>
            <PopoverTrigger>
              <IconButton
                aria-label="Snapshot settings"
                title={`Snapshot: ${selected || "Latest"}`}
                variant="ghost"
                size="sm"
                color={selected ? "blue.300" : "text.secondary"}
                icon={<Icon as={Settings} boxSize={4} />}
              />
            </PopoverTrigger>
            <Portal>
              <PopoverContent
                bg="bg.subtle"
                borderColor="border.default"
                w="340px"
                maxW="calc(100vw - 32px)"
              >
                <PopoverHeader fontSize="sm" fontWeight="medium">
                  Snapshot
                </PopoverHeader>
                <PopoverCloseButton />
                <PopoverBody p={3}>
                  <FormControl mb={3}>
                    <FormLabel htmlFor={`${id}-mode`} fontSize="xs">
                      State at
                    </FormLabel>
                    <Select
                      ref={initialFocus}
                      id={`${id}-mode`}
                      aria-label="Snapshot selection mode"
                      size="sm"
                      value={draftMode}
                      onChange={(e) =>
                        setDraftMode(e.target.value as "block" | "time")
                      }
                    >
                      <option value="block">Block</option>
                      <option value="time">Date</option>
                    </Select>
                  </FormControl>
                  {draftMode === "block" ? (
                    <FormControl>
                      <FormLabel htmlFor={`${id}-block`} fontSize="xs">
                        Block number
                      </FormLabel>
                      <Input
                        id={`${id}-block`}
                        aria-label="Block number"
                        size="sm"
                        value={draftBlock}
                        onChange={(e) => setDraftBlock(e.target.value)}
                        placeholder="Latest"
                        autoComplete="off"
                        fontFamily="mono"
                      />
                    </FormControl>
                  ) : (
                    <HistoricalDateTimePicker
                      value={draftTime}
                      onChange={setDraftTime}
                      isDisabled={loading}
                    />
                  )}
                  <HStack mt={3} justify="space-between">
                    <Button
                      size="sm"
                      variant="ghost"
                      isDisabled={loading}
                      onClick={() => {
                        setDraftBlock("");
                        setDraftTime("");
                        setDraftMode("block");
                        onClear();
                        onClose();
                      }}
                    >
                      Clear
                    </Button>
                    <Button
                      size="sm"
                      bg="primary.500"
                      color="white"
                      _hover={{ bg: "primary.600" }}
                      isDisabled={loading}
                      onClick={() => {
                        const value =
                          draftMode === "block" ? draftBlock.trim() : draftTime;
                        onModeChange(value ? draftMode : "block");
                        onBlockChange(draftMode === "block" ? value : "");
                        onTimeChange(draftMode === "time" ? value : "");
                        onClose();
                      }}
                    >
                      Set
                    </Button>
                  </HStack>
                </PopoverBody>
              </PopoverContent>
            </Portal>
          </>
        )}
      </Popover>
    </HStack>
  );
}
