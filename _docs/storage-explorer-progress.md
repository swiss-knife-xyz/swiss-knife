# Storage Explorer local implementation

Goal: implement the entire [baseline plan](storage-explorer-plan.md) locally.
Local acceptance is completed; the [requirement audit](storage-explorer-acceptance.md)
records implementation evidence and explicit activation boundaries. No commit,
push, deployment, DNS change or production node provisioning was performed.

## What is implemented

- A `/storage` inspector registered as the distinct `storage.eth.sh` tool, preserving
  Storage Slots and the separate `/_storage` persistence hub. Dedicated metadata/OG,
  catalog/discovery/sitemap registration, explorer and old-tool entry links exist.
- A React-independent storage engine: validated Solidity layout/type graphs,
  uint256 arithmetic, packing, signed/fixed-byte/UDVT values, structs, typed nested
  mappings, packed/nested arrays and short/long bytes/string previews.
- Chain/endpoint/block-hash-bound readers, canonical checks, deduplication,
  cancellation, bounded concurrency/actions/cache, sanitized errors and direct saved
  RPCs without public fallback. Pinned raw/manual access survives layout failures,
  missing code and unsupported forwarding.
- Selective Sourcify v2 artifacts associated with selected-state deployed code;
  exact verified-source compiler fallback, immutable-span validation, verified AST
  namespace discovery and our own synthetic ERC-7201 struct-layout harness.
  Unsupported legacy output remains raw/manual; no third-party extractor was copied.
- Historical EIP-1967 implementation/beacon and canonical minimal-proxy adapters.
  Proxy-owned declarations use separate `owner:` scopes, preserving owner code
  through comparisons, namespace discovery, sharing and indexed-path navigation.
- Linked Map/Table/Raw views, selected-path/member/key/index navigation, shared typed
  inputs/outputs, recent session lookups, search and 50-entry pages, 4 KiB previews,
  deliberate 64 KiB expansion, raw presets/ranges, UTC date selection and scoped
  two-snapshot comparisons. Slot derivation explains each hash/member/array step
  with source/compiler/declaration provenance.
- Versioned fragment sharing and snapshot export with exact block/code/scope
  identity and no endpoint credentials. Bounded offline file/paste import reviews
  unverified claims separately from the live inspector, without RPC requests.
- Committed native Geth storage diffs with exact chain/receipt/block/index checks,
  a separate fixed hosted/direct transport, tracer integration, paged raw evidence,
  exports and independent before/after final-diff interpretation. Optional native
  prestate witnesses establish boundary code/pointers/words without block-end reads.
  Unknown dependencies remain unresolved; manual interpretations are per side.
- Our bounded Geth JS journal captures ordered persistent/transient write attempts,
  frame/code/storage identity, hashing inputs, no-op/restored/rollback outcomes and
  observed runtime. Retained events reconcile with committed diffs. SELFDESTRUCT,
  caps and unsupported account/protocol context remain explicitly partial.
  Nested mapping candidates are decoded/re-encoded/hash-verified, with provenance.
- An opt-in Geth → SQLite indexer and operator CLI: full-block transaction traversal,
  atomic/WAL/FULL-sync storage, source/finality/owner policy, durable coverage/gaps/
  jobs, resumable/idempotent backfill, reorg and shortened-head rollback, separate
  raw evidence/layout/preimage/path tables and transactional relabeling without
  replay. Fixed read-only API pages and revision-bound cursors expose no RPC URL,
  caller-selected DB path or private source fingerprint.
- Configured history instances provide paged slot changes, discovered keys, explicit
  coverage/provenance and retained transaction journals. The browser verifies source
  block identities against its selected RPC, including same-ID forks. The default
  unconfigured page hides history controls; operator capability is read at request
  time. No empty history tab is advertised.

## Verification

All commands used `.nvmrc` Node 22.23.2.

| Check | Result |
| --- | --- |
| `pnpm test:storage` | 132 passed; 12 Docker integration tests intentionally skipped here |
| `pnpm test:storage:geth` | 12 passed on actual isolated Geth 1.16.7 |
| `pnpm test:networks` | 57 passed |
| `pnpm test:tracer` | 182 passed |
| Contract Tabs focused suite | 26 passed |
| `pnpm test:contract-explorer` | 10 passed |
| `pnpm exec tsc --noEmit` | Passed after final code edits |
| Targeted Next flat-config ESLint | Passed, including engine/UI/routes/OG/shared transport/operator CLI |
| `pnpm build` | Passed after final code edits, including dynamic runtime history gate and native SQLite route |
| `git diff --check` | Passed |

A broader `pnpm test:contract` run had **176 passed / 2 failed**: existing Bps
conversion expectations for empty input and `400` in
`components/fnParams/contractWidgets.spec.tsx`. Those files and their parameter
widget owners have no diff in this work. This is not presented as a green full
repository test run. Existing middleware-deprecation and shared WalletConnect
initialization warnings remain. The earlier dev browser's shared wallet warnings
are not attributed to storage; the latest production storage tab logged no errors
in its checked flow.

### Independent execution and durability evidence

Anvil compiles/executes `InspectorFixture.sol`; getters independently verify packed
values, array strides, nested mapping key types, strings/bytes at 0/31/32/33 bytes,
private proxy declarations, historical upgrades/beacons/clones and annotated ERC-7201
values. Reader/controller tests cover reorgs, stale operations, fork identity, raw
access during metadata work, manual precedence, search/pages, 64 KiB budgets,
owner scopes and shared-path restoration. Worker tests cover cancellation/timeouts.

Real Geth tests cover repeated/no-op/restored writes, caught/root rollback, a faulted
child, CALL/DELEGATECALL/CALLCODE, successful/reverted CREATE/CREATE2, transient writes,
SELFDESTRUCT partial status, nested preimages and intra-transaction upgrades. The
final diff upgrade test independently retains old packed before-fields versus a
new wide after-field at the exact transaction boundary.

The real CLI backfills internal writes, reopens SQLite, relabels supplied artifacts,
and repairs a canonical rewind/replacement on an exclusively test-owned node.
Additional DB checks cover >50 changes without duplicate/missing identities,
interrupted relabel rollback, separate gaps and cursor invalidation. Every test-owned
node/container terminates in cleanup.

Latest measured local fixtures: 8,200 SSTOREs collected 8,192 ordered events,
139,539 opcodes and 3,090,006 normalized bytes in 992 ms, preserving the authoritative
final value. Two internally-written blocks indexed in 83 ms, four typed paths,
151,552-byte closed database and 0.23 ms slot query. Paid RPC charges were zero for
these local tests. These figures are not mainnet throughput, retention, hosting or
monthly-service cost estimates.

### Production-mode browser and live smokes

Temporary loopback port 3216 served the production build. Verified:

- UNI layout/scalars; totalSupply selected by Enter; linked Map/Table/Raw selection;
  derivation disclosure with root formula and original compiler provenance.
- Nested `allowances[zero][zero]` decoded as zero; exact fragment-key share restored
  its pinned block/view/path on navigation. A malformed fragment rendered a useful
  error. A downloaded snapshot reimported through the actual file chooser with exact
  block/code identity and an explicit offline/unverified label.
- Aave V3 Pool implementation/private fields, a 50-entry array, proxy-owned empty
  root as a separate selectable scope, then restoration of the implementation scope.
  `_reservesCount` selected by Enter at byte 8 / two bytes with value 68. At a
  390×844 viewport, page width was 382; explorer context links also had no overflow.
- DAI ran original-compiler fallback and rendered unavailable-layout raw controls;
  a raw read and explicit user-supplied interpretation worked. A no-code address
  retained raw reading and returned a real zero word. Changing to an unavailable
  block cleared old values and displayed `The target block is unavailable.`
- Actual shared browser worker compiled the generated annotated namespace harness
  with solc 0.8.28, producing owner/paused/total members at the expected relative
  slots/offsets; solc 0.5.12 produced no layout. The temporary QA HTML was removed.
  This combines real worker and EVM fixture evidence; the live matrix did not
  include a verified annotated mainnet deployment.
- Mainnet transaction `0x78cbd9d75273f29311dcda53fdf9275e13d4c336b4554649a145cd84351969a0`
  retained eight changed slots at block 26513725 / index 0. Native prestate witness
  collection and automatic boundary decoding rendered `_lastBlockUpdated` changing
  26513724 → 26513725 while packed `_configStore` remained unchanged. Missing contexts
  remain raw. Native prestate probe: nine accounts, 156,043 bytes, 917 ms; the earlier
  diff-only response was 108,850 bytes / 180 ms. These are individual samples.
- Earlier configured-history production QA used a real local Geth/SQLite source:
  slot values 0 → 100 → 200 → 300 across blocks 4–6, source/finality/range/job status,
  six preimages, typed nested keys, raw inputs and retained journal review. That
  ephemeral node is stopped; ignored evidence remains at `.storage-index/qa-C0qyos/`.
  The final default-instance check confirms history controls are absent without a
  configured DB; page capability and cursor navigation have focused tests.
- Tools modal discovery, old-tool entry link, Aave explorer link with network/address,
  metadata/OG, persistence hub and canonical-host sitemap. OG: 200 image/png,
  39,634 bytes. The sitemap is host-scoped: a localhost 404 is expected; a curl
  request with `Host: storage.eth.sh` contains `https://storage.eth.sh/`.

The sampled hosted mainnet provider accepts native diffs/full prestate but rejected
custom JS tracing (`-32600`, invalid tracer value). Detailed collection stays on
explicit saved Geth RPCs. No other hosted chain or mainnet-wide archive guarantee
was inferred from these probes.

## Runtime and activation boundary

The original port-3215 development process disappeared during early chunk-load QA;
this task did not terminate it. The isolated 3216 production server was stopped
and the temporary worker page removed. A new `next dev --webpack --port 3215`
process restores the existing local development URL. The restored dev server was
browser-verified with UNI's nine root declarations at block 26514425. Temporary viewport overrides
were reset and no new saved networks were retained.

Operator setup is in [storage-indexer.md](storage-indexer.md). Production DNS/hosting,
mainnet archive-node provisioning, paid provider selection, retention/throughput
sizing and monthly operating costs are activation decisions. The delivered local
pipeline is reproducible; no continuously running public history service or SLA is
claimed. Unsupported extensions remain those in the baseline plan: Vyper, symbolic
inference, arbitrary assembly completeness, diamond/EIP-7702 adapters and simulation.

Unrelated pre-existing `_docs/eth-sh-migration.md` was left untouched. No branch
change, commit, push or production mutation was made.
