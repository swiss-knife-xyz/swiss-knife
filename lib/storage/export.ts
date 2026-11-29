import { isAddress } from "viem";
import {
  uint256,
  type StorageLocation,
  type StorageScope,
  type StorageValue,
} from "./model";
import { parseStorageLayout } from "./schema";
import { parseStoragePath } from "./share";
import type { ReadSessionIdentity } from "./reader";
export interface SnapshotEntry {
  location: StorageLocation;
  value?: StorageValue;
  error?: string;
}
/** Explicit allowlist: endpoint identity and transport diagnostics never enter exports. */
export function exportStorageSnapshot(
  identity: ReadSessionIdentity,
  scope: StorageScope | undefined,
  entries: SnapshotEntry[],
  code?: SnapshotCodeContext
) {
  return JSON.stringify(
    {
      format: "eth-sh.storage.snapshot",
      version: 1,
      chainId: identity.chainId,
      storageAddress: identity.address,
      block: {
        number: identity.block.number.toString(),
        hash: identity.block.hash,
      },
      ...(scope ? { scope } : {}),
      ...(code ? { code: snapshotCode(code) } : {}),
      entries: entries.map(({ location, value, error }) => ({
        location: {
          declaration: location.declaration,
          label: location.label,
          slot: location.slot.toString(),
          offset: location.offset,
          type: location.type,
          path: location.path,
        },
        ...(value ? { value } : {}),
        ...(error ? { unavailable: true } : {}),
      })),
    },
    (_, value) => (typeof value === "bigint" ? value.toString() : value),
    2
  );
}

export interface ImportedStorageSnapshot {
  chainId: number;
  storageAddress: string;
  block: { number: string; hash: `0x${string}` };
  scope?: StorageScope;
  code?: SnapshotCodeContext;
  entries: SnapshotEntry[];
}
export interface SnapshotCodeContext {
  address: string;
  runtimeHash: `0x${string}`;
  compiler?: string;
  name?: string;
  match?: "exact_match" | "match" | "manual";
}
const invalidSnapshot = (): never => {
  throw new Error(
    "Invalid storage snapshot. Import a version 1 ETH.sh snapshot with bounded entries and exact block identity."
  );
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return invalidSnapshot();
  return value as Record<string, unknown>;
};
const text = (value: unknown, max = 1024): string =>
  typeof value === "string" && value.length <= max ? value : invalidSnapshot();
const hash = (value: unknown): `0x${string}` =>
  typeof value === "string" && /^0x[\da-fA-F]{64}$/.test(value)
    ? (value as `0x${string}`)
    : invalidSnapshot();
const address = (value: unknown): string =>
  typeof value === "string" && isAddress(value)
    ? value.toLowerCase()
    : invalidSnapshot();
function snapshotCode(value: unknown): SnapshotCodeContext {
  const code = object(value);
  if (
    code.match !== undefined &&
    !["exact_match", "match", "manual"].includes(String(code.match))
  )
    return invalidSnapshot();
  return {
    address: address(code.address),
    runtimeHash: hash(code.runtimeHash),
    ...(code.compiler !== undefined ? { compiler: text(code.compiler) } : {}),
    ...(code.name !== undefined ? { name: text(code.name) } : {}),
    ...(code.match !== undefined
      ? { match: code.match as SnapshotCodeContext["match"] }
      : {}),
  };
}
/** Offline imported claims never establish live chain, code or source verification. */
export function importStorageSnapshot(source: string): ImportedStorageSnapshot {
  if (source.length > 8 * 1024 * 1024)
    throw new Error("Snapshot exceeds 8 MiB.");
  let input: Record<string, unknown>;
  try {
    input = object(JSON.parse(source));
  } catch {
    return invalidSnapshot();
  }
  if (
    input.format !== "eth-sh.storage.snapshot" ||
    input.version !== 1 ||
    !Number.isSafeInteger(input.chainId) ||
    Number(input.chainId) < 1 ||
    !Array.isArray(input.entries) ||
    input.entries.length > 4096
  )
    return invalidSnapshot();
  const block = object(input.block);
  let scope: StorageScope | undefined;
  if (input.scope !== undefined) {
    const s = object(input.scope);
    if (
      !["sourcify", "compiler", "manual", "inferred"].includes(
        String(s.provenance)
      )
    )
      return invalidSnapshot();
    scope = {
      id: text(s.id, 256),
      label: text(s.label),
      root: uint256(text(s.root, 78)).toString(),
      provenance: s.provenance as StorageScope["provenance"],
      layout: parseStorageLayout(s.layout),
    };
  }
  return {
    chainId: Number(input.chainId),
    storageAddress: address(input.storageAddress),
    block: {
      number: uint256(text(block.number, 78)).toString(),
      hash: hash(block.hash),
    },
    ...(scope ? { scope } : {}),
    ...(input.code !== undefined ? { code: snapshotCode(input.code) } : {}),
    entries: input.entries.map((raw) => {
      const entry = object(raw),
        l = object(entry.location);
      if (
        !Number.isInteger(l.offset) ||
        Number(l.offset) < 0 ||
        Number(l.offset) > 31 ||
        (entry.unavailable !== undefined && entry.unavailable !== true)
      )
        return invalidSnapshot();
      const declaration = l.declaration;
      const path = parseStoragePath({
        scope: scope?.id ?? "raw",
        declaration: declaration ?? 0,
        steps: l.path,
      });
      const location: StorageLocation = {
        ...(declaration !== undefined ? { declaration: path.declaration } : {}),
        slot: uint256(text(l.slot, 78)),
        offset: Number(l.offset),
        label: text(l.label),
        type: text(l.type),
        path: path.steps,
      };
      if (
        declaration !== undefined &&
        (!scope ||
          !scope.layout.storage[path.declaration] ||
          !scope.layout.types[location.type])
      )
        return invalidSnapshot();
      let value: StorageValue | undefined;
      if (entry.value !== undefined) {
        const v = object(entry.value);
        if (
          ![
            "scalar",
            "struct",
            "array",
            "mapping",
            "bytes",
            "unsupported",
          ].includes(String(v.kind)) ||
          (v.truncated !== undefined && typeof v.truncated !== "boolean")
        )
          return invalidSnapshot();
        value = {
          kind: v.kind as StorageValue["kind"],
          type: text(v.type),
          ...(v.raw !== undefined ? { raw: hash(v.raw) } : {}),
          ...(v.value !== undefined
            ? {
                value:
                  typeof v.value === "boolean"
                    ? v.value
                    : text(v.value, 131072),
              }
            : {}),
          ...(v.length !== undefined
            ? { length: uint256(text(v.length, 78)) }
            : {}),
          ...(v.truncated !== undefined ? { truncated: v.truncated } : {}),
          ...(v.warning !== undefined ? { warning: text(v.warning) } : {}),
        };
      }
      return {
        location,
        ...(value ? { value } : {}),
        ...(entry.unavailable
          ? { error: "Unavailable in imported snapshot." }
          : {}),
      };
    }),
  };
}
