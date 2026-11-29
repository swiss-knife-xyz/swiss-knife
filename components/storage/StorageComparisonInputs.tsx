"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { CalendarDays } from "lucide-react";
import {
  Box,
  Button,
  HStack,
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

export function StorageComparisonInputs({
  mode,
  onModeChange,
  block,
  onBlockChange,
  time,
  onTimeChange,
  loading,
  onCompare,
}: {
  mode: "block" | "time";
  onModeChange(value: "block" | "time"): void;
  block: string;
  onBlockChange(value: string): void;
  time: string;
  onTimeChange(value: string): void;
  loading: boolean;
  onCompare(): void;
}) {
  const [draftTime, setDraftTime] = useState(time);
  return (
    <Box
      display="grid"
      gridTemplateColumns={{
        base: "120px minmax(0,1fr)",
        md: "140px minmax(0,300px) auto",
      }}
      gap={2}
      alignItems="center"
      w="fit-content"
      maxW="full"
    >
      <Select
        size="sm"
        aria-label="Comparison target"
        value={mode}
        onChange={(e) => onModeChange(e.target.value as "block" | "time")}
        isDisabled={loading}
      >
        <option value="block">Block</option>
        <option value="time">Date &amp; time</option>
      </Select>
      {mode === "block" ? (
        <Input
          size="sm"
          aria-label="Comparison block number"
          value={block}
          onChange={(e) => onBlockChange(e.target.value)}
          placeholder="Enter block number"
          fontFamily="mono"
          isDisabled={loading}
          minW={0}
        />
      ) : (
        <Popover
          isLazy
          placement="bottom-start"
          modifiers={[
            {
              name: "preventOverflow",
              options: { rootBoundary: "viewport", altAxis: true, padding: 16 },
            },
          ]}
          onOpen={() => setDraftTime(time)}
        >
          {({ onClose }) => (
            <>
              <PopoverTrigger>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Comparison date and time"
                  isDisabled={loading}
                  leftIcon={<CalendarDays size={14} aria-hidden="true" />}
                  minW={0}
                  fontWeight="normal"
                  justifyContent="start"
                  title={time ? `${time.replace("T", " ")} UTC` : undefined}
                >
                  <Text isTruncated fontSize="xs">
                    {time
                      ? `${time.replace("T", " ")} UTC`
                      : "Select date & time"}
                  </Text>
                </Button>
              </PopoverTrigger>
              <Portal>
                <PopoverContent
                  bg="bg.subtle"
                  borderColor="border.default"
                  w="340px"
                  maxW="calc(100vw - 32px)"
                  maxH="calc(100dvh - 32px)"
                  overflowY="auto"
                >
                  <PopoverHeader fontSize="sm">
                    Date &amp; time (UTC)
                  </PopoverHeader>
                  <PopoverCloseButton />
                  <PopoverBody p={3}>
                    <HistoricalDateTimePicker
                      value={draftTime}
                      onChange={setDraftTime}
                      isDisabled={loading}
                    />
                    <HStack justify="space-between" mt={3}>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDraftTime("")}
                      >
                        Clear
                      </Button>
                      <Button
                        size="sm"
                        bg="primary.500"
                        color="white"
                        _hover={{ bg: "primary.600" }}
                        onClick={() => {
                          onTimeChange(draftTime);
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
      )}
      <Button
        size="sm"
        isLoading={loading}
        onClick={onCompare}
        isDisabled={!(mode === "block" ? block.trim() : time)}
        gridColumn={{ base: "2", md: "auto" }}
        justifySelf="start"
      >
        Compare
      </Button>
    </Box>
  );
}
