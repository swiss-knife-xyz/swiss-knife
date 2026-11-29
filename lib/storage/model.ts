import type { Hex } from "viem";

export const SLOT_MODULUS = 1n << 256n;
export const MAX_SLOT = SLOT_MODULUS - 1n;
export type StorageEncoding = "inplace" | "mapping" | "dynamic_array" | "bytes";
export interface StorageDeclaration {
  label: string;
  slot: string;
  offset: number;
  type: string;
  astId?: number;
  contract?: string;
}
export interface StorageType {
  label: string;
  encoding: StorageEncoding;
  numberOfBytes: string;
  key?: string;
  value?: string;
  base?: string;
  members?: StorageDeclaration[];
  underlying?: string;
}
export interface StorageLayout {
  storage: StorageDeclaration[];
  types: Record<string, StorageType>;
}
export type LayoutProvenance = "sourcify" | "compiler" | "manual" | "inferred";
export interface StorageScope {
  id: string;
  label: string;
  root: string;
  layout: StorageLayout;
  provenance: LayoutProvenance;
}
export interface LayoutArtifact {
  version: 1;
  chainId: number;
  address: string;
  name: string;
  runtimeMatch: "exact_match" | "match" | "manual";
  compiler?: string;
  scopes: StorageScope[];
  /** Runtime code must be associated with this artifact before treating it as verified. */
  runtimeBytecode?: Hex;
  warnings: string[];
  notes?: string[];
}
export type PathStep =
  | { kind: "member"; index: number }
  | { kind: "index"; index: string }
  | { kind: "key"; key: string };
export interface StoragePath {
  scope: string;
  declaration: number;
  steps: PathStep[];
}
export interface StorageLocation {
  declaration?: number;
  slot: bigint;
  offset: number;
  type: string;
  label: string;
  path: PathStep[];
}
export type ReadWord = (slot: bigint) => Promise<Hex>;
export interface StorageValue {
  kind: "scalar" | "struct" | "array" | "mapping" | "bytes" | "unsupported";
  type: string;
  raw?: Hex;
  value?: string | boolean;
  length?: bigint;
  truncated?: boolean;
  warning?: string;
}
export class StorageError extends Error {
  constructor(
    public readonly code:
      | "INVALID_LAYOUT"
      | "INVALID_PATH"
      | "READ_LIMIT"
      | "REORG"
      | "CHAIN_MISMATCH"
      | "RPC_FAILURE"
      | "UNSUPPORTED"
      | "INVALID_VALUE",
    message: string
  ) {
    super(message);
    this.name = "StorageError";
  }
}
export function uint256(value: string | bigint): bigint {
  if (
    typeof value === "string" &&
    !/^(?:0x[\da-fA-F]{1,64}|\d{1,78})$/.test(value)
  )
    throw new StorageError(
      "INVALID_VALUE",
      "Enter a non-negative decimal or hexadecimal uint256."
    );
  const n = BigInt(value);
  if (n < 0n || n > MAX_SLOT)
    throw new StorageError("INVALID_VALUE", "Value is outside uint256 range.");
  return n;
}
export const addSlot = (slot: bigint, offset: bigint) =>
  (slot + offset) % SLOT_MODULUS;
export const slotHex = (slot: bigint): Hex =>
  `0x${uint256(slot).toString(16).padStart(64, "0")}`;
export function fixedArrayLength(type: StorageType): bigint | undefined {
  if (!type.base || type.encoding !== "inplace") return;
  const m = /\[(\d+)\](?:\s+(?:storage|memory|calldata)(?:\s+ref)?)?$/.exec(
    type.label
  );
  return m ? uint256(m[1]) : undefined;
}
