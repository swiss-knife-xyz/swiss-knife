import {
  concatHex,
  encodeAbiParameters,
  isAddress,
  isHex,
  keccak256,
  stringToHex,
  type Hex,
} from "viem";
import {
  addSlot,
  fixedArrayLength,
  slotHex,
  StorageError,
  uint256,
  type PathStep,
  type ReadWord,
  type StorageLayout,
  type StorageLocation,
  type StorageType,
} from "./model";

export const hashSlot = (slot: bigint): bigint =>
  BigInt(keccak256(slotHex(slot)));
function invalid(message: string): never {
  throw new StorageError("INVALID_PATH", message);
}
export function mappingKeyHex(type: StorageType, key: string): Hex {
  if (key.length > 16384) return invalid("Mapping key exceeds 16 KiB.");
  const label = type.label;
  if (label === "string") return stringToHex(key);
  if (label === "bytes") {
    if (!isHex(key) || key.length % 2)
      return invalid("Enter even-length hexadecimal bytes.");
    return key;
  }
  if (label === "address" || label.startsWith("contract ")) {
    if (!isAddress(key)) return invalid("Enter a valid mapping-key address.");
    return encodeAbiParameters([{ type: "address" }], [key]);
  }
  if (label === "bool") {
    if (!["true", "false"].includes(key))
      return invalid("Boolean keys must be true or false.");
    return encodeAbiParameters([{ type: "bool" }], [key === "true"]);
  }
  const fixed = /^bytes([1-9]|[12]\d|3[0-2])$/.exec(label);
  if (fixed) {
    if (!isHex(key) || key.length !== 2 + Number(fixed[1]) * 2)
      return invalid(`Key must be exactly ${fixed[1]} bytes.`);
    return `${key}${"0".repeat(64 - Number(fixed[1]) * 2)}` as Hex;
  }
  const integer = /^(u?int)(\d*)$/.exec(label);
  if (integer || label.startsWith("enum ")) {
    const signed = integer?.[1] === "int";
    const bits = integer
      ? Number(integer[2] || 256)
      : Number(type.numberOfBytes) * 8;
    if (
      bits < 8 ||
      bits > 256 ||
      bits % 8 ||
      !/^-?(?:\d+|0x[\da-fA-F]+)$/.test(key) ||
      key.length > 80
    )
      return invalid("Invalid integer mapping key.");
    const n = BigInt(key);
    const bound = 1n << BigInt(signed ? bits - 1 : bits);
    if (n < (signed ? -bound : 0n) || n >= bound)
      return invalid(`Key is outside ${label} range.`);
    return slotHex(n < 0n ? (1n << 256n) + n : n);
  }
  return invalid(
    `Mapping key type ${label} needs a supported underlying type.`
  );
}
export function mappingSlot(
  layout: StorageLayout,
  type: StorageType,
  slot: bigint,
  key: string
): bigint {
  if (!type.key || !type.value) return invalid("Not a mapping.");
  let kt = layout.types[type.key];
  let depth = 0;
  while (kt.underlying) {
    if (++depth > 64) return invalid("Type nesting limit.");
    kt = layout.types[kt.underlying];
  }
  return BigInt(keccak256(concatHex([mappingKeyHex(kt, key), slotHex(slot)])));
}
export function rootLocation(
  layout: StorageLayout,
  index: number,
  root = 0n
): StorageLocation {
  const d = layout.storage[index];
  if (!Number.isInteger(index) || !d)
    return invalid("Unknown storage declaration.");
  return {
    declaration: index,
    slot: addSlot(uint256(root), BigInt(d.slot)),
    offset: d.offset,
    type: d.type,
    label: d.label,
    path: [],
  };
}
export async function childLocation(
  layout: StorageLayout,
  parent: StorageLocation,
  step: PathStep,
  read: ReadWord
): Promise<StorageLocation> {
  if (parent.path.length >= 64)
    return invalid("Storage access exceeds 64 levels.");
  const type = layout.types[parent.type];
  const path = [...parent.path, step];
  if (step.kind === "member") {
    const m = type.members?.[step.index];
    if (!Number.isInteger(step.index) || !m)
      return invalid("Unknown struct member.");
    return {
      declaration: parent.declaration,
      slot: addSlot(parent.slot, BigInt(m.slot)),
      offset: m.offset,
      type: m.type,
      label: `${parent.label}.${m.label}`,
      path,
    };
  }
  if (step.kind === "key" && type.encoding === "mapping")
    return {
      declaration: parent.declaration,
      slot: mappingSlot(layout, type, parent.slot, step.key),
      offset: 0,
      type: type.value!,
      label: `${parent.label}[${step.key}]`,
      path,
    };
  if (step.kind === "index" && type.base) {
    const index = uint256(step.index);
    const dynamic = type.encoding === "dynamic_array";
    const length = dynamic
      ? BigInt(await read(parent.slot))
      : fixedArrayLength(type);
    if (length === undefined || index >= length)
      return invalid("Array index is outside its length.");
    const base = dynamic ? hashSlot(parent.slot) : parent.slot;
    const element = layout.types[type.base];
    const size = BigInt(element.numberOfBytes);
    const packed =
      element.encoding === "inplace" &&
      !element.members &&
      !element.base &&
      size <= 32n;
    const perSlot = packed ? 32n / size : 1n;
    const stride = packed ? 1n : (size + 31n) / 32n;
    return {
      declaration: parent.declaration,
      slot: addSlot(base, (index / perSlot) * stride),
      offset: packed ? Number((index % perSlot) * size) : 0,
      type: type.base,
      label: `${parent.label}[${index}]`,
      path,
    };
  }
  return invalid("This access step does not match the storage type.");
}
export async function resolveLocation(
  layout: StorageLayout,
  declaration: number,
  steps: PathStep[],
  read: ReadWord,
  root = 0n
) {
  if (steps.length > 64) return invalid("Storage path is too deep.");
  let location = rootLocation(layout, declaration, root);
  for (const step of steps)
    location = await childLocation(layout, location, step, read);
  return location;
}
