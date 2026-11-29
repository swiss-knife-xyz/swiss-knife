// Operator/Node server only. Never import this native SQLite owner into client code.
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { keccak256, type Hex } from "viem";
import { parseStorageLayout } from "./schema";
import { uint256, type LayoutArtifact } from "./model";
import type { ObservedStoragePath } from "./preimages";
import type { StorageJournal } from "./journal";
import type { StorageTransactionDocument } from "./transaction";
import type {
  StorageIndexConfig,
  StorageHistoryCoverage,
  StorageHistoryChange,
  StorageObservedKey,
  StorageObservedPreimage,
  StorageIndexedEvidence,
  StorageHistoryPage,
} from "./historyModel";

const ADDRESS = /^0x[\da-f]{40}$/;
const HASH = /^0x[\da-f]{64}$/;
export const heightKey = (height: string | bigint) =>
  uint256(height.toString()).toString().padStart(78, "0");
const text = (value: unknown): string => {
  if (typeof value !== "string") throw new Error("Invalid storage index row.");
  return value;
};
const asHex = (value: unknown) => {
  const s = text(value);
  if (!HASH.test(s)) throw new Error("Invalid indexed hash.");
  return s as Hex;
};
function configValue(input: StorageIndexConfig): StorageIndexConfig {
  if (
    input.version !== 1 ||
    !Number.isSafeInteger(input.chainId) ||
    input.chainId <= 0 ||
    !HASH.test(input.genesisHash) ||
    !/^[\da-f]{64}$/.test(input.sourceId) ||
    !/^[\p{L}\p{N} _().-]{1,80}$/u.test(input.sourceLabel) ||
    typeof input.details !== "boolean"
  )
    throw new Error("Invalid storage index configuration.");
  if (
    !Array.isArray(input.addresses) ||
    !input.addresses.length ||
    input.addresses.length > 64
  )
    throw new Error("Opt in between 1 and 64 storage owners.");
  const addresses = [
    ...new Set(input.addresses.map((a) => a.toLowerCase())),
  ].sort();
  if (addresses.some((a) => !ADDRESS.test(a)))
    throw new Error("Invalid indexed storage owner.");
  return {
    version: 1,
    chainId: input.chainId,
    genesisHash: input.genesisHash,
    sourceId: input.sourceId,
    sourceLabel: input.sourceLabel,
    addresses,
    confirmations: uint256(input.confirmations).toString(),
    details: input.details,
  };
}
function parseJson(value: unknown, limit = 20 * 1024 * 1024): unknown {
  const raw = text(value);
  if (raw.length > limit)
    throw new Error("Indexed evidence exceeds size limit.");
  return JSON.parse(raw);
}
export class StorageIndexStore {
  readonly db: DatabaseSync;
  readonly config: StorageIndexConfig;
  private transaction = false;
  constructor(
    path: string,
    config?: StorageIndexConfig,
    readonly readOnly = false
  ) {
    this.db = new DatabaseSync(path, { readOnly });
    try {
      this.db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
      if (!readOnly) {
        this.db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
        const version = this.db
          .prepare("PRAGMA user_version")
          .get()?.user_version;
        if (version !== 0 && version !== 1)
          throw new Error("Unsupported storage index schema version.");
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK(id=1), config TEXT NOT NULL, revision TEXT NOT NULL DEFAULT '0', checked_at TEXT) STRICT;
          CREATE TABLE IF NOT EXISTS blocks (height TEXT PRIMARY KEY, number TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, parent_hash TEXT NOT NULL, detailed INTEGER NOT NULL, checked_at TEXT NOT NULL) STRICT;
          CREATE TABLE IF NOT EXISTS transactions (hash TEXT PRIMARY KEY, height TEXT NOT NULL REFERENCES blocks(height) ON DELETE CASCADE, tx_index TEXT NOT NULL, details TEXT NOT NULL, document TEXT NOT NULL, journal TEXT) STRICT;
          CREATE TABLE IF NOT EXISTS changes (tx TEXT NOT NULL REFERENCES transactions(hash) ON DELETE CASCADE, address TEXT NOT NULL, slot TEXT NOT NULL, before_word TEXT NOT NULL, after_word TEXT NOT NULL, PRIMARY KEY(tx,address,slot)) STRICT;
          CREATE TABLE IF NOT EXISTS transaction_owners (tx TEXT NOT NULL REFERENCES transactions(hash) ON DELETE CASCADE, address TEXT NOT NULL, PRIMARY KEY(tx,address)) STRICT;
          CREATE INDEX IF NOT EXISTS changes_lookup ON changes(address,slot,tx);
          CREATE TABLE IF NOT EXISTS preimages (tx TEXT NOT NULL REFERENCES transactions(hash) ON DELETE CASCADE, ordinal INTEGER NOT NULL, frame INTEGER NOT NULL, address TEXT NOT NULL, hash TEXT NOT NULL, input TEXT NOT NULL, rolled_back INTEGER NOT NULL, PRIMARY KEY(tx,ordinal)) STRICT;
          CREATE INDEX IF NOT EXISTS preimage_lookup ON preimages(address,hash);
          CREATE TABLE IF NOT EXISTS layouts (key TEXT PRIMARY KEY, address TEXT NOT NULL, code_hash TEXT NOT NULL, artifact TEXT NOT NULL) STRICT;
          CREATE TABLE IF NOT EXISTS paths (tx TEXT NOT NULL REFERENCES transactions(hash) ON DELETE CASCADE, ordinal INTEGER NOT NULL, frame INTEGER NOT NULL, address TEXT NOT NULL, code_address TEXT NOT NULL, code_hash TEXT NOT NULL, layout_key TEXT NOT NULL REFERENCES layouts(key) ON DELETE CASCADE, scope TEXT NOT NULL, slot TEXT NOT NULL, path TEXT NOT NULL, label TEXT NOT NULL, provenance TEXT NOT NULL, rolled_back INTEGER NOT NULL, PRIMARY KEY(tx,ordinal,layout_key,scope,path)) STRICT;
          CREATE INDEX IF NOT EXISTS paths_lookup ON paths(address,slot,tx);
          CREATE TABLE IF NOT EXISTS coverage (start TEXT PRIMARY KEY, end TEXT NOT NULL, end_hash TEXT NOT NULL) STRICT;
          CREATE TABLE IF NOT EXISTS job (id INTEGER PRIMARY KEY CHECK(id=1), start TEXT NOT NULL, end TEXT NOT NULL, next TEXT NOT NULL, status TEXT NOT NULL, error TEXT) STRICT;
          PRAGMA user_version=1;
        `);
      } else if (
        this.db.prepare("PRAGMA user_version").get()?.user_version !== 1
      )
        throw new Error("Unsupported storage index schema version.");
      const row = this.db.prepare("SELECT config FROM meta WHERE id=1").get();
      const normalized = config ? configValue(config) : undefined;
      if (!row) {
        if (readOnly || !normalized)
          throw new Error("Storage index is not initialized.");
        this.db
          .prepare("INSERT INTO meta(id,config) VALUES(1,?)")
          .run(JSON.stringify(normalized));
        this.config = normalized;
      } else {
        this.config = configValue(
          parseJson(row.config, 65536) as StorageIndexConfig
        );
        if (
          normalized &&
          JSON.stringify(normalized) !== JSON.stringify(this.config)
        )
          throw new Error(
            "Storage index source/contract policy differs. Use a separate database for another source or opt-in set."
          );
      }
      if (readOnly) this.db.exec("PRAGMA query_only=ON;");
    } catch (error) {
      this.db.close();
      throw error;
    }
  }
  close() {
    if (this.transaction) this.abortBlock();
    this.db.close();
  }
  readSnapshot<T>(read: () => T): T {
    this.db.exec("BEGIN");
    try {
      const result = read();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  revision() {
    return text(
      this.db.prepare("SELECT revision FROM meta WHERE id=1").get()?.revision
    );
  }
  private bump() {
    this.db
      .prepare("UPDATE meta SET revision=?, checked_at=? WHERE id=1")
      .run((BigInt(this.revision()) + 1n).toString(), new Date().toISOString());
  }
  owns(address: string) {
    return this.config.addresses.includes(address.toLowerCase());
  }
  block(number: bigint) {
    return this.db
      .prepare("SELECT * FROM blocks WHERE height=?")
      .get(heightKey(number));
  }
  previousBlock(number: bigint) {
    return this.db
      .prepare(
        "SELECT * FROM blocks WHERE height<? ORDER BY height DESC LIMIT 1"
      )
      .get(heightKey(number));
  }
  atOrBefore(number: bigint) {
    return this.db
      .prepare(
        "SELECT * FROM blocks WHERE height<=? ORDER BY height DESC LIMIT 1"
      )
      .get(heightKey(number));
  }
  countAbove(number: bigint) {
    return Number(
      this.db
        .prepare("SELECT COUNT(*) n FROM blocks WHERE height>?")
        .get(heightKey(number))?.n ?? 0
    );
  }
  ranges() {
    return this.db.prepare("SELECT * FROM coverage ORDER BY start").all();
  }
  setJob(
    from: bigint,
    to: bigint,
    next: bigint,
    status: "running" | "complete" | "failed",
    error?: string
  ) {
    this.db
      .prepare("INSERT OR REPLACE INTO job VALUES(1,?,?,?,?,?)")
      .run(
        from.toString(),
        to.toString(),
        next.toString(),
        status,
        error ?? null
      );
  }
  beginBlock(number: bigint, hash: Hex, parentHash: Hex) {
    if (
      this.readOnly ||
      this.transaction ||
      !HASH.test(hash) ||
      !HASH.test(parentHash)
    )
      throw new Error("Invalid index write transaction.");
    this.db.exec("BEGIN IMMEDIATE");
    this.transaction = true;
    try {
      const previous = number ? this.block(number - 1n) : undefined;
      if (previous && previous.hash !== parentHash)
        throw new Error(
          "Indexed parent is no longer canonical. Reconcile before backfill."
        );
      const next =
        number < (1n << 256n) - 1n ? this.block(number + 1n) : undefined;
      if (next && next.parent_hash !== hash)
        throw new Error(
          "Indexed successor is no longer canonical. Reconcile before backfill."
        );
      this.db
        .prepare("INSERT INTO blocks VALUES(?,?,?,?,0,?)")
        .run(
          heightKey(number),
          number.toString(),
          hash,
          parentHash,
          new Date().toISOString()
        );
    } catch (e) {
      this.abortBlock();
      throw e;
    }
  }
  addTransaction(
    document: StorageTransactionDocument,
    journal?: StorageJournal
  ) {
    if (
      !this.transaction ||
      document.chainId !== this.config.chainId ||
      this.block(BigInt(document.block.number))?.hash !== document.block.hash
    )
      throw new Error("Evidence does not belong to the active indexed block.");
    if (
      journal &&
      (journal.transactionHash !== document.transactionHash ||
        journal.blockHash !== document.block.hash)
    )
      throw new Error("Journal/index identity mismatch.");
    const relevant =
      document.changes.some((c) => this.owns(c.address)) ||
      journal?.hashes.some((h) => this.owns(h.address)) ||
      journal?.writes.some((w) => this.owns(w.address));
    if (!relevant) return;
    const details =
      journal?.completeness ??
      (this.config.details ? "unavailable" : "not-requested");
    this.db
      .prepare("INSERT INTO transactions VALUES(?,?,?,?,?,?)")
      .run(
        document.transactionHash,
        heightKey(document.block.number),
        heightKey(document.transactionIndex),
        details,
        JSON.stringify(document),
        journal ? JSON.stringify(journal) : null
      );
    const owner = this.db.prepare(
      "INSERT OR IGNORE INTO transaction_owners VALUES(?,?)"
    );
    for (const address of new Set([
      ...document.changes.map((c) => c.address),
      ...(journal?.writes.map((w) => w.address) ?? []),
      ...(journal?.hashes.map((h) => h.address) ?? []),
    ]))
      if (this.owns(address)) owner.run(document.transactionHash, address);
    const insert = this.db.prepare("INSERT INTO changes VALUES(?,?,?,?,?)");
    for (const change of document.changes)
      if (this.owns(change.address))
        insert.run(
          document.transactionHash,
          change.address,
          change.slot,
          change.before,
          change.after
        );
    const preimage = this.db.prepare(
      "INSERT INTO preimages VALUES(?,?,?,?,?,?,?)"
    );
    for (const hash of journal?.hashes ?? [])
      if (this.owns(hash.address))
        preimage.run(
          document.transactionHash,
          hash.order,
          hash.frame,
          hash.address,
          hash.hash,
          hash.input,
          Number(hash.rolledBack)
        );
  }
  cacheLayout(artifact: LayoutArtifact): string {
    if (
      this.readOnly ||
      artifact.chainId !== this.config.chainId ||
      !artifact.runtimeBytecode ||
      !ADDRESS.test(artifact.address.toLowerCase()) ||
      !artifact.scopes.length ||
      artifact.scopes.length > 65
    )
      throw new Error("Invalid indexed layout identity.");
    for (const scope of artifact.scopes) {
      uint256(scope.root);
      parseStorageLayout(scope.layout);
    }
    const content = JSON.stringify(artifact);
    if (content.length > 4 * 1024 * 1024)
      throw new Error("Indexed layout is too large.");
    const codeHash = keccak256(artifact.runtimeBytecode);
    const key = createHash("sha256").update(content).digest("hex");
    this.db
      .prepare("INSERT OR IGNORE INTO layouts VALUES(?,?,?,?)")
      .run(key, artifact.address.toLowerCase(), codeHash, content);
    return key;
  }
  layout(
    address: Hex,
    runtime: Hex
  ): { key: string; artifact: LayoutArtifact } | undefined {
    const row = this.db
      .prepare(
        "SELECT key,artifact FROM layouts WHERE address=? AND code_hash=? ORDER BY rowid DESC LIMIT 1"
      )
      .get(address, keccak256(runtime));
    return row
      ? {
          key: text(row.key),
          artifact: parseJson(row.artifact, 4 * 1024 * 1024) as LayoutArtifact,
        }
      : undefined;
  }
  addPath(
    tx: Hex,
    address: Hex,
    journal: StorageJournal,
    layoutKey: string,
    path: ObservedStoragePath,
    provenance: string
  ) {
    const pathJson = JSON.stringify({
      declaration: path.location.declaration,
      steps: path.location.path,
    });
    // Preserve raw preimages when a derived label/path exceeds the display/API
    // budget. Repeated long nested keys must not amplify one trace indefinitely.
    if (
      Buffer.byteLength(pathJson) > 8192 ||
      Buffer.byteLength(path.location.label) > 2048
    )
      return;
    if (!this.transaction || !this.owns(address))
      throw new Error("Path write requires an active indexed block.");
    const frame = journal.frames[path.frame];
    if (
      !frame?.runtime ||
      frame.storage !== address ||
      !journal.hashes.some(
        (h) =>
          h.order === path.order &&
          h.frame === path.frame &&
          h.hash === `0x${path.location.slot.toString(16).padStart(64, "0")}`
      )
    )
      throw new Error("Indexed path is missing its observed preimage.");
    const layout = this.db
      .prepare("SELECT address,code_hash FROM layouts WHERE key=?")
      .get(layoutKey);
    if (
      !layout ||
      layout.address !== frame.code ||
      layout.code_hash !== keccak256(frame.runtime)
    )
      throw new Error("Indexed path layout does not match executed code.");
    this.db
      .prepare("INSERT OR IGNORE INTO paths VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(
        tx,
        path.order,
        path.frame,
        address,
        frame.code,
        keccak256(frame.runtime),
        layoutKey,
        path.scope,
        `0x${path.location.slot.toString(16).padStart(64, "0")}`,
        JSON.stringify({
          declaration: path.location.declaration,
          steps: path.location.path,
        }),
        path.location.label,
        provenance,
        Number(path.rolledBack)
      );
  }
  finishBlock(number: bigint, hash: Hex, detailed: boolean) {
    if (!this.transaction || this.block(number)?.hash !== hash)
      throw new Error("No matching indexed block to commit.");
    try {
      this.db
        .prepare("UPDATE blocks SET detailed=? WHERE height=?")
        .run(Number(detailed), heightKey(number));
      const neighbors = this.db
        .prepare("SELECT * FROM coverage WHERE end>=? AND start<=?")
        .all(
          heightKey(number ? number - 1n : 0n),
          heightKey(number < (1n << 256n) - 1n ? number + 1n : number)
        );
      let start = heightKey(number),
        end = start,
        endHash = hash as string;
      for (const row of neighbors) {
        if (text(row.start) < start) start = text(row.start);
        if (text(row.end) > end) {
          end = text(row.end);
          endHash = text(row.end_hash);
        }
        this.db
          .prepare("DELETE FROM coverage WHERE start=?")
          .run(text(row.start));
      }
      this.db
        .prepare("INSERT INTO coverage VALUES(?,?,?)")
        .run(start, end, endHash);
      this.bump();
      this.db.exec("COMMIT");
      this.transaction = false;
    } catch (e) {
      this.abortBlock();
      throw e;
    }
  }
  abortBlock() {
    if (this.transaction) {
      this.db.exec("ROLLBACK");
      this.transaction = false;
    }
  }
  rollbackFrom(number: bigint) {
    if (this.readOnly || this.transaction)
      throw new Error("Cannot reconcile an active/read-only index.");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare("DELETE FROM blocks WHERE height>=?")
        .run(heightKey(number));
      this.db
        .prepare("DELETE FROM coverage WHERE start>=?")
        .run(heightKey(number));
      const previous = number ? this.block(number - 1n) : undefined;
      if (previous)
        this.db
          .prepare("UPDATE coverage SET end=?,end_hash=? WHERE end>=?")
          .run(heightKey(number - 1n), text(previous.hash), heightKey(number));
      else
        this.db
          .prepare("DELETE FROM coverage WHERE end>=?")
          .run(heightKey(number));
      this.bump();
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  markChecked() {
    this.db
      .prepare("UPDATE meta SET checked_at=? WHERE id=1")
      .run(new Date().toISOString());
  }
  async rebuildPaths(
    from: bigint,
    to: bigint,
    derive: (evidence: StorageIndexedEvidence) => Promise<void>
  ) {
    if (
      this.readOnly ||
      this.transaction ||
      from < 0n ||
      to < from ||
      to - from >= 10000n
    )
      throw new Error("Invalid label rebuild range.");
    this.db.exec("BEGIN IMMEDIATE");
    this.transaction = true;
    try {
      this.db
        .prepare(
          "DELETE FROM paths WHERE tx IN (SELECT hash FROM transactions WHERE height>=? AND height<=?)"
        )
        .run(heightKey(from), heightKey(to));
      let height = heightKey(from),
        index = "";
      while (true) {
        const row = this.db
          .prepare(
            "SELECT * FROM transactions WHERE height>=? AND height<=? AND (height>? OR (height=? AND tx_index>?)) ORDER BY height,tx_index LIMIT 1"
          )
          .get(heightKey(from), heightKey(to), height, height, index);
        if (!row) break;
        if (row.journal !== null)
          await derive({
            document: parseJson(row.document) as StorageTransactionDocument,
            journal: parseJson(row.journal) as StorageJournal,
          });
        height = text(row.height);
        index = text(row.tx_index);
      }
      this.bump();
      this.db.exec("COMMIT");
      this.transaction = false;
    } catch (e) {
      this.abortBlock();
      throw e;
    }
  }
  coverage(address: string): StorageHistoryCoverage {
    address = address.toLowerCase();
    if (!this.owns(address))
      throw new Error("This storage owner is not indexed.");
    const ranges = this.db
      .prepare("SELECT * FROM coverage ORDER BY start LIMIT 101")
      .all();
    const count = this.db
      .prepare(
        "SELECT COUNT(*) n,COALESCE(SUM(detailed),0) detailed FROM blocks"
      )
      .get()!;
    const meta = this.db
      .prepare("SELECT revision,checked_at FROM meta WHERE id=1")
      .get()!;
    const job = this.db.prepare("SELECT * FROM job WHERE id=1").get();
    return {
      version: 1,
      chainId: this.config.chainId,
      genesisHash: this.config.genesisHash,
      sourceLabel: this.config.sourceLabel,
      address,
      revision: text(meta.revision),
      confirmations: this.config.confirmations,
      ranges: ranges.slice(0, 100).map((r) => ({
        from: BigInt(text(r.start)).toString(),
        to: BigInt(text(r.end)).toString(),
        endHash: asHex(r.end_hash),
      })),
      rangesTruncated: ranges.length > 100,
      blocks: String(count.n),
      detailedBlocks: String(count.detailed),
      lastCheckedAt: meta.checked_at === null ? null : text(meta.checked_at),
      job: job
        ? {
            from: text(job.start),
            to: text(job.end),
            next: text(job.next),
            status: text(job.status),
            ...(job.error ? { error: text(job.error) } : {}),
          }
        : undefined,
    };
  }
  private cursor(
    input: string | undefined,
    filter: string
  ): { height: string; index: string; ordinal: number } | undefined {
    if (!input) return;
    if (input.length > 2048 || !/^[\w-]+$/.test(input))
      throw new Error("Invalid history cursor.");
    const value = JSON.parse(Buffer.from(input, "base64url").toString());
    if (value.revision !== this.revision() || value.filter !== filter)
      throw new Error("History changed during paging. Refresh the results.");
    if (
      !/^\d{78}$/.test(value.height) ||
      !/^\d{78}$/.test(value.index) ||
      !Number.isSafeInteger(value.ordinal) ||
      value.ordinal < 0
    )
      throw new Error("Invalid history cursor.");
    return value;
  }
  private nextCursor(filter: string, row: Record<string, unknown>) {
    return Buffer.from(
      JSON.stringify({
        revision: this.revision(),
        filter,
        height: row.height,
        index: row.tx_index,
        ordinal: row.cursor_id ?? 0,
      })
    ).toString("base64url");
  }
  changes(
    address: string,
    slot: Hex,
    cursor?: string,
    limit = 50
  ): StorageHistoryPage<StorageHistoryChange> {
    address = address.toLowerCase();
    const coverage = this.coverage(address);
    if (!HASH.test(slot) || !Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new Error("Invalid slot history query.");
    const filter = `changes:${address}:${slot}`,
      before = this.cursor(cursor, filter);
    const rows = this.db
      .prepare(
        `SELECT c.*,t.height,t.tx_index,t.details,b.hash block_hash,b.number FROM changes c JOIN transactions t ON c.tx=t.hash JOIN blocks b ON t.height=b.height WHERE c.address=? AND c.slot=? ${before ? "AND (t.height<? OR (t.height=? AND t.tx_index<?))" : ""} ORDER BY t.height DESC,t.tx_index DESC LIMIT ?`
      )
      .all(
        address,
        slot,
        ...(before ? [before.height, before.height, before.index] : []),
        limit + 1
      );
    return {
      coverage,
      items: rows.slice(0, limit).map((r) => ({
        transactionHash: asHex(r.tx),
        block: { number: text(r.number), hash: asHex(r.block_hash) },
        transactionIndex: BigInt(text(r.tx_index)).toString(),
        address: address as Hex,
        slot,
        before: asHex(r.before_word),
        after: asHex(r.after_word),
        details: text(r.details) as StorageHistoryChange["details"],
      })),
      nextCursor:
        rows.length > limit
          ? this.nextCursor(filter, rows[limit - 1])
          : undefined,
    };
  }
  keys(
    address: string,
    cursor?: string,
    includeAttempts = false,
    limit = 50
  ): StorageHistoryPage<StorageObservedKey> {
    address = address.toLowerCase();
    const coverage = this.coverage(address);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new Error("Invalid key query.");
    const filter = `keys:${address}:${includeAttempts}`,
      before = this.cursor(cursor, filter);
    // A repeated hashing input in distinct layouts may have multiple valid
    // interpretations. The rowid is the stable final tie-breaker for paging.
    const rows = this.db
      .prepare(
        `SELECT p.*,p.rowid cursor_id,t.height,t.tx_index,b.hash block_hash,b.number FROM paths p JOIN transactions t ON p.tx=t.hash JOIN blocks b ON t.height=b.height WHERE p.address=? ${includeAttempts ? "" : "AND p.rolled_back=0"} ${before ? "AND (t.height<? OR (t.height=? AND t.tx_index<?) OR (t.height=? AND t.tx_index=? AND p.rowid<?))" : ""} ORDER BY t.height DESC,t.tx_index DESC,p.rowid DESC LIMIT ?`
      )
      .all(
        address,
        ...(before
          ? [
              before.height,
              before.height,
              before.index,
              before.height,
              before.index,
              before.ordinal,
            ]
          : []),
        limit + 1
      );
    return {
      coverage,
      items: rows.slice(0, limit).map((r) => ({
        transactionHash: asHex(r.tx),
        block: { number: text(r.number), hash: asHex(r.block_hash) },
        order: Number(r.ordinal),
        frame: Number(r.frame),
        codeAddress: text(r.code_address) as Hex,
        codeHash: asHex(r.code_hash),
        scope: text(r.scope),
        slot: asHex(r.slot),
        path: parseJson(r.path, 16384),
        label: text(r.label),
        provenance: text(r.provenance),
        rolledBack: !!r.rolled_back,
      })),
      nextCursor:
        rows.length > limit
          ? this.nextCursor(filter, rows[limit - 1])
          : undefined,
    };
  }
  evidence(address: string, hash: Hex): StorageIndexedEvidence {
    if (!HASH.test(hash) || !this.owns(address))
      throw new Error("Invalid indexed transaction query.");
    const row = this.db
      .prepare(
        "SELECT t.document,t.journal FROM transactions t JOIN transaction_owners o ON o.tx=t.hash WHERE t.hash=? AND o.address=?"
      )
      .get(hash, address.toLowerCase());
    if (!row)
      throw new Error(
        "No indexed evidence for this storage owner/transaction."
      );
    return {
      document: parseJson(row.document) as StorageTransactionDocument,
      journal:
        row.journal === null
          ? undefined
          : (parseJson(row.journal) as StorageJournal),
    };
  }
  preimages(
    address: string,
    cursor?: string,
    includeAttempts = false,
    limit = 50
  ): StorageHistoryPage<StorageObservedPreimage> {
    address = address.toLowerCase();
    const coverage = this.coverage(address);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new Error("Invalid preimage query.");
    const filter = `preimages:${address}:${includeAttempts}`,
      before = this.cursor(cursor, filter);
    const rows = this.db
      .prepare(
        `SELECT p.*,p.ordinal cursor_id,t.height,t.tx_index,b.hash block_hash,b.number FROM preimages p JOIN transactions t ON p.tx=t.hash JOIN blocks b ON t.height=b.height WHERE p.address=? ${includeAttempts ? "" : "AND p.rolled_back=0"} ${before ? "AND (t.height<? OR (t.height=? AND t.tx_index<?) OR (t.height=? AND t.tx_index=? AND p.ordinal<?))" : ""} ORDER BY t.height DESC,t.tx_index DESC,p.ordinal DESC LIMIT ?`
      )
      .all(
        address,
        ...(before
          ? [
              before.height,
              before.height,
              before.index,
              before.height,
              before.index,
              before.ordinal,
            ]
          : []),
        limit + 1
      );
    const labels = this.db.prepare(
      "SELECT * FROM paths WHERE tx=? AND ordinal=? AND address=? ORDER BY layout_key,scope LIMIT 4"
    );
    return {
      coverage,
      items: rows.slice(0, limit).map((r) => ({
        transactionHash: asHex(r.tx),
        block: { number: text(r.number), hash: asHex(r.block_hash) },
        order: Number(r.ordinal),
        frame: Number(r.frame),
        hash: asHex(r.hash),
        input: text(r.input) as Hex,
        rolledBack: !!r.rolled_back,
        interpretations: labels
          .all(text(r.tx), Number(r.ordinal), address)
          .map((p) => ({
            label: text(p.label),
            scope: text(p.scope),
            provenance: text(p.provenance),
            codeAddress: text(p.code_address) as Hex,
            codeHash: asHex(p.code_hash),
            slot: asHex(p.slot),
            path: parseJson(p.path, 8192),
          })),
      })),
      nextCursor:
        rows.length > limit
          ? this.nextCursor(filter, rows[limit - 1])
          : undefined,
    };
  }
}
