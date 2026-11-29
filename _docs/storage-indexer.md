# Local storage history indexer

The local history path uses Geth's native committed diff plus our bounded custom
write/preimage collector, persisted in SQLite through the repository's Node 22
runtime. It is an explicit operator-run process. The application only reads the
resulting database; it never accepts an RPC URL or a database path from a request.

## Run a bounded backfill

Use `nvm use` first. Configure `STORAGE_INDEX_RPC_URL` in the operator process,
then run:

```sh
pnpm storage:index \
  --db .storage-index/ethereum.sqlite \
  --chain 1 \
  --address 0x000000000004444c5dc75cB358380D2e3dE08A90 \
  --from 26500000 --to 26500010 \
  --confirmations 12 --label 'Ethereum archive'
```

This is an invocation example, not a checked-in mainnet backfill. The operator RPC
must provide historical transaction state, `prestateTracer` diffMode and custom
JavaScript tracing for detailed evidence. `--no-details` indexes committed diffs
only. When custom tracing is unavailable, committed block coverage is retained
with unavailable details rather than fabricated keys. `--no-layouts` skips automatic
provider layout lookups; cached/imported interpretations remain usable. Raw diffs,
observed runtime and preimages are preserved independently. Automatic Sourcify
enrichment is capped at 128 attempted code identities per invocation; further
uncached identities retain raw evidence.

Repeat `--address` for up to 64 opted-in storage owners. The chain/genesis, source
fingerprint, owner set, confirmation depth and detail policy belong to that DB.
Another source, fork or owner set requires another DB. RPC credentials remain in
the named environment variable (`--rpc-env` changes its name); URLs are not command
arguments and diagnostics omit provider messages. The DB retains an opaque source
fingerprint, which the public API excludes. Use a human-readable source label.

Each invocation covers at most 10,000 blocks. It traces **every transaction** in
those blocks, including transactions whose top-level destination is elsewhere;
top-level address filtering would miss internal writes. Unrelated transactions
are discarded after collection. Relevant transactions retain their original
bounded documents/journals so historical code and interpretation can be reviewed.

Initial historic ranges need archive state or the equivalent retained execution
data. A recent full node's retention does not imply arbitrary historic backfill.
The tested implementation is Geth 1.16.7. Alchemy's sampled hosted endpoint accepts
native diffs but rejects our custom JS tracer, so it is not the selected detailed
indexer source. No dedicated mainnet node or recurring paid service was activated.

## Durability, resume and reorgs

SQLite uses WAL, foreign keys, FULL synchronous commits and a single block write
transaction. An interrupted/incomplete block leaves no completed coverage, slot
changes or key rows. Other readers can still see the prior committed snapshot.
The job records requested start/end, next block, state and a safe error summary.
Resume by repeating the range. Existing canonical blocks are skipped idempotently.

Slot and block identities retain exact string precision; lexically sortable padded
uint256 keys avoid JavaScript-number ordering. One transaction can affect several
opted-in owners. Final persistent changes are indexed separately from write
attempts and transient values. Raw preimages survive missing layouts.

Every separate coverage range has a canonical end-hash anchor. Before and after a
backfill, reconciliation checks those anchors against the configured source.
Orphaned blocks and their transactions/changes/preimages/derived paths are removed
atomically. The next pass rebuilds the missing range. A shortened canonical head
is handled explicitly. Automatic rollback is limited to 128 indexed blocks; a
deeper mismatch requires operator review rather than silent deletion. Provider
failure/pruned block access does not by itself establish a reorg.

Adjacent range merges verify both known predecessor and successor links. Gaps
remain separate ranges. Confirmation depth defaults to 12 blocks and is a
configurable operational policy, not a consensus-finality assertion. Depth 0 is
used for local dev fixtures and remains visible in the UI. The API exposes the
last canonical-check time; it does not advertise continuous monitoring.

## Layouts and key labels

Observed executed code is matched exactly to a selective Sourcify layout. Failed
layout enrichment preserves raw evidence. Layout artifacts are cached separately
from immutable slot/preimage data. Code address/hash, scope, full typed path,
observing transaction/order/frame, provenance and rollback status accompany each
derived path. Canonical re-encoding must reproduce the captured preimage and hash.
Hashes from unrelated implementations are not assigned another code's key types.

`--layouts artifact-array.json` imports at most 64 versioned `LayoutArtifact`
objects, bounded to 4 MiB total. The CLI validates layouts, requires observed code
association, and marks imported interpretations manual. Use this for local
compiler fixtures or explicit namespace scopes. It does not convert a manual
interpretation into provider verification. Labels/paths beyond their bounded
display/API budgets remain raw preimages.

After correcting a supplied artifact, repeat the range with `--relabel` to rebuild
derived paths from the stored journals. No transaction replay is needed for label
rebuilding. Its transaction rolls back on failure and preserves raw evidence.
Indexed code/layout changes do not cause old values to adopt the latest layout.

The discovered-key page shows observed hashing inputs, typed interpretations when
available, unresolved hashes and optional rolled-back observations. A hashing
input is not a complete key inventory or proof of a committed mapping write.
Transient operations stay in their transaction journal and do not enter persistent
slot history. The selected variable's history is explicitly physical-slot history
until historical interpretation is established.

## Serve history locally

Set `STORAGE_HISTORY_DB` to the fixed database file in the app server process.
Configure it only for an index intended for that instance's visitors; local/private
fixtures should stay on a loopback instance. The default unconfigured instance
returns an explicit unavailable API response and does not show history controls.
The storage page reads this capability at request time, so an operator-configured
instance can expose its real source without publishing an empty history tab.
There is no automatic data-source fallback.

`GET /api/storage/history` accepts bounded public identity/filter parameters for
coverage, changes, keys/preimages and a retained transaction. It opens the DB
read-only and uses one consistent read transaction. Pages contain at most 50
records. Cursors bind the source revision and filter; backfill/reorg/relabel changes
invalidate them with a refresh response. Coverage lists the first 100 ranges and
explicitly reports truncation, gaps and pending/failed jobs.

The browser checks chain/genesis, the displayed coverage anchor and each displayed
record block against its selected RPC before presenting evidence. A same-ID fork
mismatch stays an error. Saved RPC settings load first, remain direct in the
browser, and never reach the server. Selecting another slot/session discards late
responses. Raw history values retain their own block/transaction identities;
operation decoding uses the stored journal's observed runtime. Missing word/layout
dependencies remain unavailable.

Persistent production storage and an operator service are a separate deployment
step. An ephemeral hosting filesystem is insufficient for durable history. This
implementation has not started a public chain-wide service or activated DNS.

## Verification and measured local workload

```sh
nvm use
pnpm test:storage
pnpm test:storage:geth
pnpm exec tsc --noEmit
pnpm build
```

The explicit Geth suite uses isolated official Docker containers with random
loopback ports, stops them after testing, and removes test-owned temporary DBs.
It backfills real internal writes, reopens SQLite, invokes the actual CLI, rebuilds
labels, rewinds the exclusively test-owned Geth head and indexes a replacement
block. Unit tests separately cover interruption/resume, gaps, paging/revision
invalidation, shortened heads, missing detailed capability and source isolation.

A sampled two-block/two-transaction local backfill took 74–90 ms, persisted four
typed key observations in a 147,456-byte closed database, and answered a slot query
in 0.21–0.29 ms. A separate production-browser fixture indexed blocks 4–6 and showed
the mapping slot changing 0 → 100 → 200 → 300, with three detailed blocks, six
preimages and retained journals. These are local dev workloads with no paid RPC
charges. Mainnet throughput, full retention, CPU/disk sizing and monthly hosting
cost remain deployment measurements; the fixture does not establish them.
