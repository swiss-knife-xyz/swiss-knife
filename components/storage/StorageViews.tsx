"use client";
import {
  Fragment,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import {
  Box,
  Button,
  HStack,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
} from "@chakra-ui/react";
import type {
  StorageLayout,
  StorageLocation,
  StorageValue,
} from "@/lib/storage/model";
import { slotHex } from "@/lib/storage/model";
import { StorageRawValue } from "./StorageRawValue";
import type { StorageView } from "@/lib/storage/share";

export interface StorageRow {
  id: string;
  location: StorageLocation;
  value?: StorageValue;
  error?: string;
  pending?: boolean;
}
export const previewValue = (row: StorageRow) =>
  row.pending
    ? "Loading…"
    : row.error
      ? "Read unavailable"
      : row.value?.value !== undefined
        ? String(row.value.value)
        : row.value?.kind === "mapping"
          ? "Enter a key to explore"
          : row.value?.kind === "struct"
            ? `${row.value.length} members`
            : row.value?.kind === "array"
              ? `${row.value.length ?? "Unknown"} items`
              : "Not read";

export function formatMapField(
  label: string,
  type: string,
  value: string,
  columns: number
) {
  if (columns < 2) return value.length === 1 ? value : "…";
  const full = `${label} ${type} = ${value}`;
  if (full.length <= columns) return full;
  const compact = `${label} = ${value}`;
  if (compact.length <= columns) return compact;
  let display = value;
  if (value.length > columns) {
    // Preserve the low bytes of padded hex values when the full word won't fit.
    if (/^0x[0-9a-f]+$/i.test(value)) {
      display = value.replace(/^0x0+(?=.)/i, "0x");
      if (display.length > columns) {
        const tail = Math.ceil((columns - 1) / 2);
        display =
          columns < 6
            ? "…" + value.slice(1 - columns)
            : value.slice(0, columns - tail - 1) + "…" + value.slice(-tail);
      }
    } else {
      display = value.slice(0, columns - 1) + "…";
    }
  }
  return label.length <= columns ? label + "\n" + display : display;
}

function MapField({
  label,
  type,
  value,
}: {
  label: string;
  type: string;
  value: string;
}) {
  const container = useRef<HTMLSpanElement>(null);
  const character = useRef<HTMLSpanElement>(null);
  const [columns, setColumns] = useState(0);
  useLayoutEffect(() => {
    const box = container.current!;
    const unit = character.current!;
    const measure = () => {
      const width = unit.getBoundingClientRect().width;
      if (width)
        setColumns(Math.floor(box.getBoundingClientRect().width / width));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(unit);
    return () => observer.disconnect();
  }, []);
  return (
    <Text
      as="span"
      ref={container}
      w="full"
      fontFamily="mono"
      fontSize="xs"
      lineHeight="16px"
      whiteSpace="pre"
      overflow="hidden"
    >
      <span
        ref={character}
        aria-hidden="true"
        style={{ position: "absolute", width: "1ch" }}
      />
      {columns ? formatMapField(label, type, value, columns) : label}
    </Text>
  );
}

export function StorageViews({
  view,
  layout,
  rows,
  selected,
  onSelect,
  expanded,
  expandedRow,
  expandedRef,
  chainId,
}: {
  view: StorageView;
  chainId?: number;
  layout?: StorageLayout;
  rows: StorageRow[];
  selected?: string;
  onSelect(row: StorageRow): void;
  expanded?: ReactNode;
  expandedRow?: string;
  expandedRef?: Ref<HTMLDivElement>;
}) {
  const expansionId = useId();
  if (view === "map" && layout) {
    const slots = new Map<string, StorageRow[]>();
    for (const row of rows) {
      if (!layout.types[row.location.type]) continue;
      const slot = row.location.slot.toString();
      slots.set(slot, [...(slots.get(slot) ?? []), row]);
    }
    return (
      <Box overflowX="auto" pb={2}>
        <Box minW="700px">
          <HStack
            ml="112px"
            justify="space-between"
            fontFamily="mono"
            fontSize="xs"
            color="text.secondary"
            mb={3}
            aria-hidden="true"
          >
            {[32, 28, 24, 20, 16, 12, 8, 4, 0].map((n) => (
              <Text key={n}>{n}</Text>
            ))}
          </HStack>
          {[...slots].map(([slot, fields]) => (
            <Box
              key={slot}
              ref={
                fields.some((row) => row.id === expandedRow)
                  ? expandedRef
                  : undefined
              }
              scrollMarginTop="24px"
            >
              <HStack mb={2} align="stretch" spacing={3}>
                <Text
                  fontFamily="mono"
                  fontSize="xs"
                  w="100px"
                  flexShrink={0}
                  py={3}
                  title={slotHex(BigInt(slot))}
                >
                  Slot{" "}
                  {BigInt(slot) < 10000n
                    ? slot
                    : `0x…${BigInt(slot).toString(16).slice(-8)}`}
                </Text>
                <Box
                  flex={1}
                  minH="44px"
                  position="relative"
                  bg="whiteAlpha.50"
                  backgroundImage="repeating-linear-gradient(to left, transparent 0, transparent calc(3.125% - 1px), rgba(255,255,255,0.08) calc(3.125% - 1px), rgba(255,255,255,0.08) 3.125%)"
                >
                  {fields.map((row) => {
                    const type = layout.types[row.location.type];
                    const bytes = BigInt(type.numberOfBytes);
                    const span =
                      bytes > 32n ? ` · ${(bytes + 31n) / 32n} slots` : "";
                    const size = Math.min(32, Number(bytes));
                    // Inset internal edges without shifting the underlying byte grid.
                    const right = row.location.offset;
                    const insetRight = right > 0 ? 2 : 0;
                    const insetLeft = right + size < 32 ? 2 : 0;
                    return (
                      <Button
                        key={row.id}
                        position="absolute"
                        top={0}
                        bottom={0}
                        right={`calc(${(right / 32) * 100}% + ${insetRight}px)`}
                        w={`calc(${(size / 32) * 100}% - ${insetRight + insetLeft}px)`}
                        minW={0}
                        h="full"
                        borderRadius="sm"
                        px="2px"
                        size="sm"
                        variant="outline"
                        bg={selected === row.id ? "blue.900" : "whiteAlpha.100"}
                        borderColor={
                          selected === row.id
                            ? "blue.300"
                            : size < 32
                              ? "whiteAlpha.400"
                              : "whiteAlpha.200"
                        }
                        onClick={() => onSelect(row)}
                        isDisabled={row.pending}
                        _disabled={
                          row.pending
                            ? { opacity: 1, cursor: "progress" }
                            : undefined
                        }
                        aria-pressed={selected === row.id}
                        aria-expanded={
                          expanded !== undefined
                            ? expandedRow === row.id
                            : undefined
                        }
                        aria-controls={
                          expanded !== undefined && expandedRow === row.id
                            ? expansionId
                            : undefined
                        }
                        aria-label={`Inspect ${row.location.label}, byte ${row.location.offset}, ${bytes} bytes${span ? ", collapsed span" : ""}`}
                        title={`${row.location.label}: ${previewValue(row).slice(0, 256)}${span}`}
                        overflow="hidden"
                      >
                        <MapField
                          label={row.location.label}
                          type={type.label}
                          value={
                            previewValue(row).replace(/[\r\n\t]/g, " ") + span
                          }
                        />
                      </Button>
                    );
                  })}
                </Box>
              </HStack>
              {expanded && fields.some((row) => row.id === expandedRow) && (
                <Box
                  id={expansionId}
                  role="region"
                  aria-label="Selected storage variable"
                  ml={{ base: 0, md: "112px" }}
                  mb={4}
                  position="sticky"
                  left={0}
                  maxW={{ base: "calc(100vw - 48px)", md: "none" }}
                >
                  {expanded}
                </Box>
              )}
            </Box>
          ))}
        </Box>
      </Box>
    );
  }
  return (
    <Box overflowX="auto">
      <Table size="sm" variant="simple">
        <Thead>
          <Tr>
            <Th>{view === "raw" ? "Slot" : "Variable"}</Th>
            <Th>{view === "raw" ? "Physical slot" : "Type / location"}</Th>
            <Th>Value</Th>
          </Tr>
        </Thead>
        <Tbody>
          {rows.map((row) => (
            <Fragment key={row.id}>
              <Tr
                bg={selected === row.id ? "whiteAlpha.100" : undefined}
                cursor="pointer"
                _hover={{ bg: "whiteAlpha.100" }}
                _focusVisible={{
                  outline: "2px solid",
                  outlineColor: "blue.300",
                  outlineOffset: "-2px",
                }}
                tabIndex={0}
                aria-label={`Inspect ${row.location.label}`}
                aria-expanded={
                  expanded !== undefined ? expandedRow === row.id : undefined
                }
                aria-controls={
                  expanded && expandedRow === row.id ? expansionId : undefined
                }
                onClick={() => onSelect(row)}
                onKeyDown={(e) => {
                  if (
                    e.target === e.currentTarget &&
                    (e.key === "Enter" || e.key === " ")
                  ) {
                    e.preventDefault();
                    onSelect(row);
                  }
                }}
              >
                <Td>
                  <Text fontFamily="mono" maxW="300px" overflowWrap="anywhere">
                    {view === "raw"
                      ? row.location.slot < 10000n
                        ? row.location.slot.toString()
                        : `0x…${row.location.slot.toString(16).slice(-8)}`
                      : row.location.label}
                  </Text>
                </Td>
                <Td
                  fontFamily="mono"
                  fontSize="xs"
                  maxW="300px"
                  overflowWrap="anywhere"
                >
                  {view === "raw" ? (
                    slotHex(row.location.slot)
                  ) : (
                    <>
                      {layout?.types[row.location.type]?.label ??
                        row.location.type}
                      <Text color="text.secondary" mt={1}>
                        Slot {row.location.slot.toString()} · byte{" "}
                        {row.location.offset}
                      </Text>
                    </>
                  )}
                </Td>
                <Td
                  fontFamily="mono"
                  fontSize="xs"
                  maxW="400px"
                  overflowWrap="anywhere"
                >
                  {view === "raw" && row.value?.raw ? (
                    <StorageRawValue
                      value={row.value.raw}
                      chainId={chainId}
                      compact
                      label={`Slot ${row.location.slot.toString()} value`}
                    />
                  ) : view === "raw" ? (
                    (row.error ?? "No scalar word read")
                  ) : (
                    previewValue(row)
                  )}
                </Td>
              </Tr>
              {expanded && expandedRow === row.id && (
                <Tr>
                  <Td colSpan={3} p={3}>
                    <Box
                      ref={expandedRef}
                      scrollMarginTop="80px"
                      id={expansionId}
                      role="region"
                      aria-label="Selected storage variable"
                    >
                      {expanded}
                    </Box>
                  </Td>
                </Tr>
              )}
            </Fragment>
          ))}
        </Tbody>
      </Table>
    </Box>
  );
}
