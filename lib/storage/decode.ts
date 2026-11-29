import { hexToBytes, type Hex } from "viem";
import { hashSlot } from "./access";
import {
  addSlot,
  fixedArrayLength,
  StorageError,
  type ReadWord,
  type StorageLayout,
  type StorageLocation,
  type StorageValue,
} from "./model";

export function sliceStorageWord(raw: Hex, offset: number, size: number): Hex {
  if (
    !/^0x[\da-fA-F]{64}$/.test(raw) ||
    !Number.isInteger(size) ||
    !Number.isInteger(offset) ||
    size < 1 ||
    size > 32 ||
    offset < 0 ||
    offset + size > 32
  )
    throw new StorageError(
      "INVALID_VALUE",
      "Invalid word or packed byte range."
    );
  const end = 66 - offset * 2;
  return `0x${raw.slice(end - size * 2, end)}`;
}
/** Decode a single requested location. Children are separate lazy accesses. */
export async function decodeStorageValue(
  layout: StorageLayout,
  location: StorageLocation,
  read: ReadWord,
  byteLimit = 4096
): Promise<StorageValue> {
  if (!Number.isInteger(byteLimit) || byteLimit < 0 || byteLimit > 65536)
    throw new StorageError(
      "READ_LIMIT",
      "Dynamic byte preview exceeds 64 KiB."
    );
  let type = layout.types[location.type];
  let depth = 0;
  while (type.underlying) {
    if (++depth > 64)
      throw new StorageError("INVALID_LAYOUT", "Type nesting limit.");
    type = layout.types[type.underlying];
  }
  const base = { type: type.label };
  if (type.encoding === "mapping") return { ...base, kind: "mapping" };
  if (type.members)
    return { ...base, kind: "struct", length: BigInt(type.members.length) };
  if (type.base)
    return {
      ...base,
      kind: "array",
      length:
        type.encoding === "dynamic_array"
          ? BigInt(await read(location.slot))
          : fixedArrayLength(type),
    };
  const raw = await read(location.slot);
  if (type.encoding === "bytes") {
    const n = BigInt(raw);
    const long = (n & 1n) === 1n;
    const length = long ? (n - 1n) / 2n : (n & 255n) / 2n;
    if ((!long && length > 31n) || (long && length < 32n))
      throw new StorageError(
        "INVALID_VALUE",
        "Invalid storage bytes/string length encoding."
      );
    const count = Number(
      length < BigInt(byteLimit) ? length : BigInt(byteLimit)
    );
    let content: Hex;
    if (!long) content = `0x${raw.slice(2, 2 + count * 2)}`;
    else {
      const start = hashSlot(location.slot);
      const words = await Promise.all(
        Array.from({ length: Math.ceil(count / 32) }, (_, i) =>
          read(addSlot(start, BigInt(i)))
        )
      );
      content = `0x${words
        .map((w) => w.slice(2))
        .join("")
        .slice(0, count * 2)}`;
    }
    if (type.label !== "string")
      return {
        ...base,
        kind: "bytes",
        raw,
        value: content,
        length,
        truncated: length > BigInt(count),
      };
    try {
      // A truncated UTF-8 preview may end halfway through a code point. Stream
      // decoding retains that incomplete suffix without mislabelling valid text.
      const value = new TextDecoder("utf-8", { fatal: true }).decode(
        hexToBytes(content),
        { stream: length > BigInt(count) }
      );
      return {
        ...base,
        kind: "bytes",
        raw,
        value,
        length,
        truncated: length > BigInt(count),
      };
    } catch {
      return {
        ...base,
        kind: "bytes",
        raw,
        value: content,
        length,
        truncated: length > BigInt(count),
        warning: "Content is not valid UTF-8; showing bytes.",
      };
    }
  }
  const size = Number(type.numberOfBytes);
  if (size > 32 || type.encoding !== "inplace")
    return {
      ...base,
      raw,
      kind: "unsupported",
      warning: "Unsupported storage encoding; showing the raw word.",
    };
  const bytes = sliceStorageWord(raw, location.offset, size);
  const n = BigInt(bytes);
  if (type.label === "bool") {
    if (n !== 0n && n !== 1n)
      return {
        ...base,
        raw,
        kind: "unsupported",
        value: bytes,
        warning: "Non-canonical boolean value.",
      };
    return { ...base, raw, kind: "scalar", value: n === 1n };
  }
  if (type.label === "address" || type.label.startsWith("contract "))
    return { ...base, raw, kind: "scalar", value: bytes };
  if (/^uint\d*$/.test(type.label) || type.label.startsWith("enum "))
    return { ...base, raw, kind: "scalar", value: n.toString() };
  if (/^int\d*$/.test(type.label)) {
    const bits = BigInt(size * 8);
    return {
      ...base,
      raw,
      kind: "scalar",
      value: (n >= 1n << (bits - 1n) ? n - (1n << bits) : n).toString(),
    };
  }
  if (/^bytes\d+$/.test(type.label))
    return { ...base, raw, kind: "scalar", value: bytes };
  return {
    ...base,
    raw,
    kind: "unsupported",
    value: bytes,
    warning: "Underlying storage type is unavailable; showing bytes.",
  };
}
