import { isAddress } from "viem";
import { parseContractAddressInput } from "@/lib/contractExplorerInput";
import { parseTraceInput } from "@/lib/tracer/input";
import {
  StorageError,
  uint256,
  type PathStep,
  type StoragePath,
} from "./model";
export type StorageView = "map" | "table" | "raw";
export type StorageInputMode = "contract" | "transaction";
export interface StorageTransactionInput {
  chainId: number;
  hash: string;
}
export function storageInputMode(url: URL): StorageInputMode {
  const tab = url.searchParams.get("tab");
  if (tab !== null && tab !== "contract" && tab !== "transaction")
    return invalid();
  return tab ?? (url.searchParams.has("tx") ? "transaction" : "contract");
}
function queryChainId(url: URL) {
  const value = url.searchParams.get("chainId") ?? "1";
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
    return invalid();
  return Number(value);
}
export function parseStorageTransactionShare(
  url: URL
): StorageTransactionInput | undefined {
  if (storageInputMode(url) !== "transaction") return;
  if (url.toString().length > 8192) return invalid();
  const chainId = queryChainId(url);
  const tx = url.searchParams.get("tx");
  if (!tx) return { chainId, hash: "" };
  return parseTraceInput(tx, chainId);
}
export function storageTransactionShareUrl(
  base: string,
  input: StorageTransactionInput
) {
  if (!Number.isSafeInteger(input.chainId) || input.chainId < 1)
    return invalid();
  const parsed = parseTraceInput(input.hash, input.chainId);
  const url = new URL(base);
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  url.searchParams.set("chainId", String(parsed.chainId));
  url.searchParams.set("tx", parsed.hash.toLowerCase());
  return url.toString();
}
export interface StorageShare {
  chainId: number;
  address: string;
  block?: string;
  compareBlock?: string;
  view: StorageView;
  rawTab?: "table" | "custom";
  path?: StoragePath;
}
const invalid = (): never => {
  throw new StorageError("INVALID_PATH", "Invalid storage share link.");
};
function record(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return invalid();
  return v as Record<string, unknown>;
}
export function parseStoragePath(input: unknown): StoragePath {
  const v = record(input);
  if (
    typeof v.scope !== "string" ||
    v.scope.length > 256 ||
    !Number.isInteger(v.declaration) ||
    Number(v.declaration) < 0 ||
    Number(v.declaration) > 4095 ||
    !Array.isArray(v.steps) ||
    v.steps.length > 64
  )
    return invalid();
  return {
    scope: v.scope,
    declaration: Number(v.declaration),
    steps: v.steps.map((inputStep) => {
      const s = record(inputStep);
      if (
        s.kind === "member" &&
        Number.isInteger(s.index) &&
        Number(s.index) >= 0 &&
        Number(s.index) < 16384
      )
        return { kind: "member", index: Number(s.index) };
      if (s.kind === "index" && typeof s.index === "string")
        return { kind: "index", index: uint256(s.index).toString() };
      if (
        s.kind === "key" &&
        typeof s.key === "string" &&
        s.key.length <= 16384
      )
        return { kind: "key", key: s.key };
      return invalid();
    }) as PathStep[],
  };
}
export function storageShareUrl(base: string, share: StorageShare): string {
  if (
    !Number.isSafeInteger(share.chainId) ||
    share.chainId < 1 ||
    !isAddress(share.address)
  )
    return invalid();
  const url = new URL(base);
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  url.searchParams.set("chainId", String(share.chainId));
  url.searchParams.set("address", share.address.toLowerCase());
  url.searchParams.set("view", share.view);
  if (share.view === "raw" && share.rawTab === "custom")
    url.searchParams.set("rawTab", "custom");
  if (share.block)
    url.searchParams.set("block", uint256(share.block).toString());
  if (share.compareBlock)
    url.searchParams.set(
      "compareBlock",
      uint256(share.compareBlock).toString()
    );
  if (share.path)
    url.hash = new URLSearchParams({
      path: JSON.stringify({ version: 1, ...parseStoragePath(share.path) }),
    }).toString();
  if (url.toString().length > 8192)
    throw new StorageError(
      "READ_LIMIT",
      "Selection is too large for a share link. Export JSON instead."
    );
  return url.toString();
}
export function parseStorageShare(url: URL): StorageShare | undefined {
  if (storageInputMode(url) !== "contract" || !url.searchParams.has("address"))
    return;
  if (url.toString().length > 8192) return invalid();
  const rawAddress = url.searchParams.get("address") ?? "";
  const parsed = parseContractAddressInput(rawAddress);
  const address = parsed?.address ?? rawAddress;
  const chainId = parsed?.chainId ?? queryChainId(url);
  if (!isAddress(address)) return invalid();
  const view = url.searchParams.get("view") ?? "map";
  const rawTab = url.searchParams.get("rawTab") ?? "table";
  if (rawTab !== "table" && rawTab !== "custom") return invalid();
  if (!["map", "table", "raw"].includes(view)) return invalid();
  const rawPath = new URLSearchParams(url.hash.slice(1)).get("path");
  let path: StoragePath | undefined;
  if (rawPath) {
    try {
      const p = record(JSON.parse(rawPath));
      if (p.version !== 1) return invalid();
      path = parseStoragePath(p);
    } catch {
      return invalid();
    }
  }
  const block = url.searchParams.get("block");
  const compareBlock = url.searchParams.get("compareBlock");
  return {
    address,
    chainId,
    view: view as StorageView,
    ...(rawTab === "custom" ? { rawTab: "custom" as const } : {}),
    ...(block ? { block: uint256(block).toString() } : {}),
    ...(compareBlock ? { compareBlock: uint256(compareBlock).toString() } : {}),
    ...(path ? { path } : {}),
  };
}
