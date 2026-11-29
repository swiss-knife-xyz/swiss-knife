import {
  StorageError,
  fixedArrayLength,
  uint256,
  type StorageDeclaration,
  type StorageLayout,
  type StorageType,
} from "./model";

const fail = (message: string): never => {
  throw new StorageError("INVALID_LAYOUT", message);
};
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail("Expected a storage layout object.");
  return value as Record<string, unknown>;
}
function text(value: unknown, field: string, max = 1024): string {
  if (typeof value !== "string" || !value.length || value.length > max)
    return fail(`Invalid ${field}.`);
  return value;
}
function declaration(input: unknown): StorageDeclaration {
  const v = object(input);
  const slot = uint256(text(v.slot, "slot", 78)).toString();
  if (
    !Number.isInteger(v.offset) ||
    Number(v.offset) < 0 ||
    Number(v.offset) > 31
  )
    return fail("Invalid storage byte offset.");
  return {
    label: text(v.label, "variable label"),
    slot,
    offset: Number(v.offset),
    type: text(v.type, "variable type"),
    ...(Number.isSafeInteger(v.astId) ? { astId: Number(v.astId) } : {}),
    ...(typeof v.contract === "string"
      ? { contract: text(v.contract, "contract") }
      : {}),
  };
}
/** Accept only bounded compiler-style structure; never retain untrusted object prototypes. */
export function parseStorageLayout(input: unknown): StorageLayout {
  const v = object(input);
  if (!Array.isArray(v.storage) || v.storage.length > 4096)
    return fail("Layout must have at most 4,096 declarations.");
  const sourceTypes =
    v.types === null && !v.storage.length ? {} : object(v.types);
  if (Object.keys(sourceTypes).length > 4096)
    return fail("Layout has too many types.");
  const types: Record<string, StorageType> = Object.create(null);
  let members = 0;
  for (const [id, inputType] of Object.entries(sourceTypes)) {
    text(id, "type identifier");
    const t = object(inputType);
    if (
      !["inplace", "mapping", "dynamic_array", "bytes"].includes(
        String(t.encoding)
      )
    )
      return fail("Unsupported layout encoding.");
    const bytes = uint256(text(t.numberOfBytes, "type size", 78));
    if (bytes === 0n) return fail("A storage type cannot occupy zero bytes.");
    const type: StorageType = {
      label: text(t.label, "type label"),
      encoding: t.encoding as StorageType["encoding"],
      numberOfBytes: bytes.toString(),
    };
    const integer = /^(?:u?int)(\d*)$/.exec(type.label);
    const fixedBytes = /^bytes(\d+)$/.exec(type.label);
    if (integer) {
      const bits = Number(integer[1] || 256);
      if (
        bits < 8 ||
        bits > 256 ||
        bits % 8 ||
        bytes !== BigInt(bits / 8) ||
        type.encoding !== "inplace"
      )
        return fail("Invalid integer storage type.");
    }
    if (
      fixedBytes &&
      (Number(fixedBytes[1]) < 1 ||
        Number(fixedBytes[1]) > 32 ||
        bytes !== BigInt(fixedBytes[1]) ||
        type.encoding !== "inplace")
    )
      return fail("Invalid fixed bytes type.");
    if (
      (type.label === "address" || type.label.startsWith("contract ")) &&
      (bytes !== 20n || type.encoding !== "inplace")
    )
      return fail("Invalid address storage type.");
    if (type.label === "bool" && (bytes !== 1n || type.encoding !== "inplace"))
      return fail("Invalid boolean storage type.");
    for (const field of ["key", "value", "base", "underlying"] as const)
      if (t[field] !== undefined) type[field] = text(t[field], `${field} type`);
    if (t.members !== undefined) {
      if (!Array.isArray(t.members) || (members += t.members.length) > 16384)
        return fail("Too many struct members.");
      type.members = t.members.map(declaration);
    }
    if (
      type.encoding === "mapping" &&
      (!type.key || !type.value || bytes !== 32n)
    )
      return fail("Invalid mapping type.");
    if (type.encoding === "dynamic_array" && (!type.base || bytes !== 32n))
      return fail("Invalid dynamic array type.");
    if (type.encoding === "bytes" && bytes !== 32n)
      return fail("Invalid dynamic bytes type.");
    types[id] = type;
  }
  const storage = v.storage.map(declaration);
  for (const t of Object.values(types)) {
    for (const id of [t.base, t.key, t.value, t.underlying])
      if (id && !types[id])
        return fail(`Missing referenced storage type: ${id}.`);
    for (const m of t.members ?? []) check(m);
  }
  for (const d of storage) check(d);
  function check(d: StorageDeclaration) {
    const type = types[d.type];
    if (!type) return fail(`Missing storage type: ${d.type}.`);
    const size = BigInt(type.numberOfBytes);
    if (size <= 32n && BigInt(d.offset) + size > 32n)
      return fail("A packed value crosses its storage word.");
    if (
      (size > 32n ||
        type.encoding !== "inplace" ||
        type.members ||
        type.base) &&
      d.offset !== 0
    )
      return fail("Storage containers must start on a slot boundary.");
  }
  // Static recursive types cannot describe finite storage. Dynamic recursion is legal.
  const done = new Set<string>();
  function visit(id: string, path: Set<string>) {
    if (path.size > 64) return fail("Storage type nesting exceeds 64 levels.");
    if (done.has(id)) return;
    if (path.has(id)) return fail("Recursive static storage type.");
    const t = types[id];
    if (t.encoding !== "inplace") return;
    const next = new Set(path).add(id);
    for (const child of [
      ...(t.members?.map((m) => m.type) ?? []),
      ...(t.base ? [t.base] : []),
      ...(t.underlying ? [t.underlying] : []),
    ])
      visit(child, next);
    done.add(id);
  }
  for (const id of Object.keys(types)) visit(id, new Set());
  for (const type of Object.values(types)) {
    const size = BigInt(type.numberOfBytes);
    if (
      type.underlying &&
      (type.encoding !== "inplace" ||
        types[type.underlying].encoding !== "inplace" ||
        types[type.underlying].numberOfBytes !== type.numberOfBytes)
    )
      return fail("Underlying type does not match its storage size.");
    if (type.members) {
      const end = type.members.reduce((max, member) => {
        const next =
          BigInt(member.slot) * 32n +
          BigInt(member.offset) +
          BigInt(types[member.type].numberOfBytes);
        return next > max ? next : max;
      }, 0n);
      if (((end + 31n) / 32n) * 32n !== size)
        return fail("Struct size does not match its member locations.");
    }
    if (type.base && type.encoding === "inplace") {
      const length = fixedArrayLength(type);
      if (length === undefined || length === 0n)
        return fail("Invalid fixed-array length.");
      const element = types[type.base];
      const bytes = BigInt(element.numberOfBytes);
      const packed =
        element.encoding === "inplace" &&
        !element.members &&
        !element.base &&
        bytes <= 32n;
      const perSlot = packed ? 32n / bytes : 1n;
      const stride = packed ? 32n : ((bytes + 31n) / 32n) * 32n;
      if (((length + perSlot - 1n) / perSlot) * stride !== size)
        return fail("Fixed-array size does not match its element layout.");
    }
  }
  return { storage, types };
}
export function importStorageLayout(json: string): StorageLayout {
  if (json.length > 2 * 1024 * 1024)
    return fail("Layout import exceeds 2 MiB.");
  try {
    return parseStorageLayout(JSON.parse(json));
  } catch (error) {
    if (error instanceof StorageError) throw error;
    return fail("Enter valid storage layout JSON.");
  }
}
