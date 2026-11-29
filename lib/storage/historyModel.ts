import type { Hex } from "viem";
import type { StorageJournal } from "./journal";
import type { StorageTransactionDocument } from "./transaction";

export interface StorageIndexConfig {
  version: 1;
  chainId: number;
  genesisHash: Hex;
  /** Private, opaque source fingerprint. Never included in public API output. */
  sourceId: string;
  sourceLabel: string;
  addresses: string[];
  confirmations: string;
  details: boolean;
}
export interface StorageHistoryCoverage {
  version: 1;
  chainId: number;
  genesisHash: Hex;
  sourceLabel: string;
  address: string;
  revision: string;
  confirmations: string;
  ranges: { from: string; to: string; endHash: Hex }[];
  rangesTruncated: boolean;
  blocks: string;
  detailedBlocks: string;
  lastCheckedAt: string | null;
  job?: {
    from: string;
    to: string;
    next: string;
    status: string;
    error?: string;
  };
}
export interface StorageHistoryChange {
  transactionHash: Hex;
  block: { number: string; hash: Hex };
  transactionIndex: string;
  address: Hex;
  slot: Hex;
  before: Hex;
  after: Hex;
  details: "complete" | "partial" | "unavailable" | "not-requested";
}
export interface StorageObservedKey {
  transactionHash: Hex;
  block: { number: string; hash: Hex };
  order: number;
  frame: number;
  codeAddress: Hex;
  codeHash: Hex;
  scope: string;
  slot: Hex;
  path: unknown;
  label: string;
  provenance: string;
  rolledBack: boolean;
}
export interface StorageIndexedEvidence {
  document: StorageTransactionDocument;
  journal?: StorageJournal;
}
export interface StorageObservedPreimage {
  transactionHash: Hex;
  block: { number: string; hash: Hex };
  order: number;
  frame: number;
  hash: Hex;
  input: Hex;
  rolledBack: boolean;
  interpretations: {
    label: string;
    scope: string;
    provenance: string;
    codeAddress: Hex;
    codeHash: Hex;
    slot: Hex;
    path: unknown;
  }[];
}
export interface StorageHistoryPage<T> {
  coverage: StorageHistoryCoverage;
  items: T[];
  nextCursor?: string;
}
