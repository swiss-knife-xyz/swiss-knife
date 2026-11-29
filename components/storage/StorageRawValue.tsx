"use client";
import { useState } from "react";
import { Box, HStack, Icon, Link, Text } from "@chakra-ui/react";
import { FiArrowUpRight } from "react-icons/fi";
import { DarkSelect } from "@/components/DarkSelect";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import { InputField } from "@/components/InputField";
import { getPath } from "@/utils";
import subdomains from "@/subdomains";
import {
  detectStorageValueFormat,
  formatStorageValue,
  storageValueFormats,
} from "@/lib/storage/valueFormat";

const formats = storageValueFormats.map((value) => ({
  value,
  label: value === "hex" ? "Hex" : value,
}));
export function StorageRawValue({
  value,
  chainId,
  compact = false,
  defaultFormat,
  label = "Storage value",
}: {
  value: string;
  chainId?: number;
  compact?: boolean;
  defaultFormat?: string;
  label?: string;
}) {
  const [selection, setSelection] = useState<{
    value: string;
    format: string;
  }>();
  const format =
    selection?.value === value
      ? selection.format
      : (defaultFormat ?? detectStorageValueFormat(value));
  const formatted = formatStorageValue(value, format);
  const address = format === "address" && /^0x[\da-fA-F]{40}$/.test(formatted);
  return (
    <HStack
      spacing={2}
      flexWrap={{ base: "wrap", md: "nowrap" }}
      align="center"
      minW={0}
    >
      <Box flex={1} minW={0}>
        {!compact ? (
          <InputField
            value={formatted}
            copyValue={formatted}
            onChange={() => {}}
            isReadOnly
            placeholder=""
            aria-label={label}
          />
        ) : address && chainId !== undefined ? (
          <Link
            href={`${getPath(subdomains.CONTRACT.base)}${chainId}/${formatted}`}
            isExternal
            onClick={(e) => e.stopPropagation()}
            color="blue.200"
            fontFamily="mono"
            fontSize="xs"
            overflowWrap="anywhere"
          >
            {formatted}
            <Icon
              as={FiArrowUpRight}
              boxSize={3.5}
              ml={1}
              verticalAlign="middle"
              aria-hidden="true"
            />
          </Link>
        ) : (
          <Text fontFamily="mono" fontSize="xs" overflowWrap="anywhere">
            {formatted}
          </Text>
        )}
      </Box>
      <HStack spacing={1} onClick={(e) => e.stopPropagation()}>
        {compact && (
          <CopyToClipboard
            textToCopy={formatted}
            size="xs"
            aria-label={`Copy ${label.toLowerCase()}`}
          />
        )}
        <DarkSelect
          ariaLabel={`${label} format`}
          size="sm"
          controlProps={{
            h: compact ? 7 : 8,
            minH: compact ? 7 : 8,
            borderRadius: "md",
            fontSize: "xs",
          }}
          boxProps={{ w: "104px", flexShrink: 0 }}
          options={formats}
          selectedOption={
            formats.find((option) => option.value === format) ?? formats[0]
          }
          setSelectedOption={(option) => {
            if (option) setSelection({ value, format: String(option.value) });
          }}
        />
      </HStack>
    </HStack>
  );
}
