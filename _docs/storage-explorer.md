# Storage Explorer

Local route: `/storage`. Registered production identity: `storage.eth.sh`.
Registration is code configuration; DNS/hosting activation is a separate step.
Storage Slots redirects here; the `/_storage` persistence hub remains independent.

## Inputs and shared links

**Contract** and **Transaction** have independent network selections. Both accept
known block-explorer URLs through the existing explorer parsers; pasting a link
fills the address/hash and selects its network. Unknown explorer hosts require a
bare address/hash and an explicit network selection.

- Contract: `?chainId=1&address=0x…`, with optional `block`, `view`,
  `compareBlock` and the existing versioned selected-path fragment.
- Transaction: `?chainId=1&tx=0x…`. The address/hash determines the input tab;
  explicit `tab` parameters in older links remain supported.
- Either `address` or `tx` can contain a URL-encoded explorer link; the parser
  infers the explorer's network and canonicalizes the URL to public identity.
- Links with only an address or transaction hash prefill the input and wait for
  Inspect/Load; the user can choose the network first. The homepage omits
  `chainId` for bare addresses/hashes and preserves networks supplied by explorer
  URLs or address chain prefixes.
- Shared links with an explicit network restore and load after saved RPC settings
  are ready. Successful submissions update the address bar. Inactive tab
  inputs/results stay available when switching.
- Contract links predating the tabs remain valid. Browser history navigation
  restores the matching mode and aborts stale work. Shared URLs exclude endpoint
  credentials and unrelated query/fragment data.

## Snapshot inspection

The UNI, Aave V3 Pool and Uniswap V4 PoolManager examples ship layout-only JSON
in `lib/storage/examples/layouts.v1.json`. A 450 ms skeleton precedes the local
map preview; storage values always come from the selected live RPC and pinned
snapshot. Preview controls stay disabled until the live inspection is ready.
Cached layouts are associated with chain, code address and runtime hash; changed
implementations or historical code fall back to normal layout discovery.
Refresh the layouts with `pnpm exec tsx scripts/capture-storage-example-layouts.ts`.

Select a contract/name and network. The gear beside the tabs contains block/UTC
date settings; a selected historical snapshot appears beside it. Edits apply only
with **Set**; closing the popover discards them. Choose **Clear**, then **Set**
for current state. One inspection pins the
chain, saved endpoint revision, storage owner, block number and block hash.
Date selection reuses the historical-query resolver. A two-block comparison
compares the selected physical location and retains both interpretation contexts
across upgrades; it does not establish intervening history.

Map, Table and Raw share one reader and selected location. Map shows byte packing
with low-order bytes at the right. Containers are lazy: supply mapping keys,
select struct members, or request array pages. Search filters declarations known
to the selected layout. It does not enumerate mapping entries or scan the chain.

Sourcify v2 is the first layout provider. The selective response is checked for
chain, address, runtime match and actual selected-state code. If unavailable,
verified-source import and the shared Solidity worker compile the original exact
compiler input/settings/version. Only compiler-declared immutable spans may vary
when establishing a compiled runtime association. Verified source alone does not
establish layout support.

### Inferred contract layouts

If verified layout resolution fails, the contract inspector sends the already
resolved runtime to a disposable worker. Empty code, runtimes over 128 KiB and
explicit proxy-owner paths skip this fallback. A verified empty layout still
takes precedence. No extra RPC is needed to infer the layout. The usual pinned
storage reads populate the map. Raw and manual inspection remain available on
timeout (10 seconds), invalid output, integrity failure or no inferred fields.

The map and table mark estimates as unverified. Synthetic labels identify
packed fields and container slots. Fixed bytes describe the displayed slice,
not a Solidity type assertion. Mapping keys and array elements are unknown.
Inference stays out of verified artifacts, persistent caches, transaction
decoding and indexing.

#### Updating the pinned engine

The files under `public/external/laymark` come from [Laymark
e28d74e](https://github.com/erratumxyz/laymark/tree/e28d74eb42fdda94a0e213bf329dcebba6dd42a9)
with the browser wrapper and the 0.1.6 engine. The pinned build uses Rust
1.91.0 on aarch64-apple-darwin and the upstream `web/Cargo.lock` (SHA-256
`e5ccb9d157acec55c597e8b2984231ac6e7eedb8b85a6b24c24095da2cd54b8d`).
The app never installs or rebuilds Laymark.

1. Review the pinned source, build script and lockfile changes. Use a fresh
   disposable directory with the upstream checkout in `src`, a separate
   `cargo` directory and a copy of [the rustc wrapper](../scripts/laymark-rustc.sh)
   at `./laymark-rustc.sh`. Install Rust 1.91.0 with the `wasm32-unknown-unknown`
   target. Fetch locked dependencies, then isolate the build from credentials
   and the network. Start with an empty `src/web/target` and no custom Rust flags.

   ```sh
   export CARGO_HOME="$(pwd -P)/cargo"
   export LAYMARK_SOURCE="$(pwd -P)/src"
   cargo +1.91.0 fetch --locked --manifest-path src/web/Cargo.toml
   # Inside the isolated environment, with the same two variables set
   RUSTC_WRAPPER="$(pwd -P)/laymark-rustc.sh" cargo +1.91.0 build \
     --frozen --release --manifest-path src/web/Cargo.toml --target wasm32-unknown-unknown
   ```

   The wrapper normalizes local crate metadata and remaps source and Cargo
   paths to `/laymark` and `/cargo`. Repeat in a different directory and compare
   both outputs byte for byte before updating the pins.

2. Copy `src/web/target/wasm32-unknown-unknown/release/laymark_web.wasm` as
   `laymark.wasm`. As in upstream `web/build.sh`, concatenate the byte lengths
   of the generated w1, w20 and w32 tables as three little-endian u32s followed
   by the three files in that order to produce `names.bin`. Only Vyper detection
   triggers that second fetch. Keep the three license files alongside the assets.
3. Review the new SHA-256 values in `lib/storage/laymark.ts` and test the actual
   artifacts with `pnpm test:storage`. The worker rejects modules with imports.
   Keep the source revision, hashes and artifacts together in the review.

Raw reads and manual import are available while layout resolution runs. An explicit
manual scope cancels automatic metadata work and is labelled user supplied.
Automatic late results cannot replace it. Imported JSON is bounded and validated
before traversal; it is not persisted globally or embedded into share URLs.

Supported encodings include packed scalars, signed integers, fixed bytes, structs,
fixed/dynamic/packed/nested arrays, typed nested mappings, and short/long
strings/bytes. Invalid UTF-8 remains bytes. Constants and immutables are not given
persistent storage locations. Unknown types and locations retain raw evidence.

EIP-1967 implementation/beacon and canonical EIP-1167 adapters resolve code at the
selected block while reading the original storage owner. Resolution is bounded to
eight hops and rejects loops/missing code. ERC-7201 annotations use verified AST
discovery and our own synthetic struct-layout harness. Harness code supplies
structure, never runtime-match evidence. Root storage and namespaces are separate
scopes. For a resolved proxy, **Load proxy's own layout** adds separately named
`owner:` scopes; switching to them preserves the original runtime/address through
comparison, namespace discovery and shared-path restoration. Overlapping declarations
are never silently merged with implementation fields. Arbitrary assembly, diamonds, Vyper, inference and EIP-7702 delegation are
not advertised as complete supported layouts.

## Read policy and limits

All ordinary reads use `getPublicClient` after saved settings load. A saved
endpoint replaces public defaults, including forks sharing a public chain ID.
User RPC URLs stay in the browser and are never sent to metadata/tracing routes.
Endpoint failures use the shared recovery mechanism. Rendered/exported diagnostics
do not include RPC credentials.

EIP-1898 canonical block-hash selectors are preferred. Only explicit selector-format
rejection enables number-pinned reads; archive/network failure does not change
the endpoint. Each completed read action rechecks the canonical block hash.
Changing the contract/network/snapshot/endpoint aborts and clears the previous view.

Defaults: six concurrent reads, 50 declarations or array items per page, 256
distinct slots per action, 4 KiB byte preview, and explicit 64 KiB expansion.
Expanded bytes have a separate 2,050-word budget. Session caching holds at most
4,096 words, with deduplication for packed fields. Failed reads are not cached as
zero. Layout caching is in-memory, bounded, and associated with deployed code.

Public share queries contain chain/address/block/view; typed paths and keys use a
versioned URL fragment. Secrets, endpoint identities and manual layouts are
excluded. Custom-chain recipients must configure that chain themselves. Snapshot
JSON exports retain exact words, bigint precision, block identity, scope provenance
and selected code address/runtime hash. **Import snapshot for offline review** accepts
version 1 files/pasted JSON up to 8 MiB and 4,096 entries, paged at 50. Imported values
and source labels remain unverified claims; review makes no RPC requests and never
replaces the live inspector. Slot derivation/source disclosure reconstructs the
selected declared mapping/member/array path against the pinned reader.

## Transaction evidence

Both Storage Explorer and the call tracer offer an explicit **Load storage
changes** action. This uses a separate `StorageTransactionDocument`, not callTracer
events or a subtraction of two block snapshots. `prestateTracer` with `diffMode`
captures the exact transaction boundary, including other transactions within
the same block.

`POST /api/storage/trace` accepts only `{chainId, hash}`. It reuses the fixed hosted
transport's same-origin validation, bounded streams, timeout, quota and credential
handling. `alchemyStorageTraceNetworks` in `data/networks.ts` is a separate,
explicit hosted capability list, independently checked for both diffMode and
normal prestate on 2026-11-29. CallTracer support alone does not enable this feature.
Both routes use the server-only `ALCHEMY_API_KEY`, shared with Trace; the transport
is guarded by `server-only` so a client import fails the Next.js build. Requests
from the browser contain only chain ID and transaction hash, never the provider
key. No arbitrary tracer source, method or RPC URL is accepted. Saved endpoints are attempted directly without hosted/public
fallback. Public hosting unavailability allows an ordinary direct RPC attempt;
hosted provider failures/rate limits do not trigger more requests elsewhere.

The collector verifies chain ID, receipt hash/status, block hash/number and
transaction index, then rechecks canonical block/receipt after tracing. Geth's
documented diff format omits an inserted slot on the before side and a cleared
slot on the after side; only that specific format normalizes omission to zero.
Reverted transactions can succeed as traces with zero committed changes.

The document preserves owner, exact slot words, code fields actually supplied by
the provider, block/transaction identity and explicit limitations. Maximum 4,096
accounts, 16,384 changed slots, and 8 MiB trace input. The UI pages 50 changes at
a time and exports allowlisted public evidence. Direct viem transport parsing
occurs before the application output-size check; hosted streaming reads are
bounded before parsing.

`decodeTransactionLocation` reuses the storage decoder only with words evidenced
at the requested boundary. It refuses missing dependencies rather than borrowing
block-end values. Visible transaction rows show before/after words immediately and resolve names
in the background, without expansion. Up to three rows decode concurrently;
prestate and per-runtime layout/namespace requests are shared. Each resolved name
replaces the heading, with the physical slot underneath. Before and after layouts
are resolved independently. Resolved rows are static; unresolved rows can still
expand to expose details and manual layouts. When boundary code/pointer words
are missing, a separate fixed native `prestateTracer` operation collects a transaction
prestate witness (`/api/storage/prestate` for allowlisted public hosting, direct for
saved RPCs). Witness identity/code/words must agree with the committed document.
The transaction decoder follows both EIP-1967 and recognized legacy ZeppelinOS
implementation pointers from boundary words. Legacy pointers are selected only
when executable proxy bytecode references the legacy slot with PUSH32/SLOAD.
Public sender/recipient/input words and receipt log words provide at most 64
mapping-key candidates. The input transaction must match the receipt's hash,
block and index. A bounded search through the code-associated layout recomputes
mapping paths (including nested mappings); only an exact physical-slot match is
shown. Candidates do not establish variable names by themselves. Dynamic
string/bytes keys and paths outside the search budget still need explicit keys
or trace preimages. This does not infer semantic token units or packed flags.
Owner and implementation scopes remain separate, including intra-transaction
upgrades. Missing dependencies/code, beacon-return context and EIP-7702 remain
explicitly unresolved rather than borrowing block-end state. Manual interpretations
are available independently for each side. Collected witnesses join JSON exports.

## Ordered write evidence

After a committed diff loads, **Load ordered writes and preimages** requests our
fixed JavaScript collector directly from a saved Geth RPC. The hosted provider
rejects custom tracers and is never used for this operation. Failure preserves the
committed diff. No generic method/tracer relay is added to the application server.

The collector captures persistent/transient write attempts, current persistent
words, proposed words, opcode order/PC, call-frame/code/storage identities and
hashing inputs. Frame outcomes propagate ancestor rollback. Repeated no-op writes
and transactions that restore an initial value remain visible. Retained persistent
events reconcile against the native committed diff; incomplete or contradictory
detailed evidence is labelled partial while the native diff remains authoritative.
Transient prior values are not collected and are displayed as unavailable.

Collection caps: two million opcode steps, 8,192 writes, 8,192 preimages, 4,096
frames, 128 frame depth, 4 KiB per hashing input, 256 KiB total hashing input and
512 KiB captured runtime code. The tracer continues execution without collecting
more capped items and returns a partial flag. No full opcode/memory dump is fetched
by default. Account lifecycle/protocol changes without reconciled SSTORE evidence
also remain partial instead of acquiring fabricated events. Observed SELFDESTRUCT
always marks details partial because account deletion semantics vary with fork rules;
the native final diff remains authoritative. Faulted child writes retain rolled-back
outcomes even when their parent catches the failure.

The paged write viewer keeps storage owner and executed code distinct. Its explicit
interpretation action associates verified layouts with the runtime observed in the
selected frame, preserving both implementations during an intra-transaction upgrade.
This labels an executed operation, not an inferred transaction-boundary layout.
Manual layouts remain explicitly user supplied. Persistent compiler layouts are
not automatically applied to transient storage. Decoding uses evidenced words only;
missing long-byte dependencies remain unavailable.

Mapping recovery decodes a candidate key using its declared type, re-encodes the
whole captured preimage, and verifies the resulting hash/location. Nested mappings
and structs are traversed within fixed work/result limits. Rolled-back observations
keep their provenance; observed keys are not a complete key inventory. Array
indices are not guessed by this search. Namespace roots use the selected scope.

## Indexed history

The local Geth/SQLite indexer, fixed read-only history API, paged physical-slot
history and discovered-preimage browser are implemented. See the
[operator guide](storage-indexer.md) for configuration, durable coverage, resume,
reorg handling, separate layout/key caches, relabeling and measured local workloads.
The default app instance needs an explicitly configured `STORAGE_HISTORY_DB`;
history controls appear only when that source is configured. Missing or out-of-scope
coverage remains unavailable. No public mainnet history
service has been activated.

The browser matches indexed blocks against the selected RPC before displaying
records. Slot history retains exact raw before/after words and transaction/block
identities. Stored journals can be opened without replaying the transaction.
Typed observed paths retain code/scope provenance and only navigate into a matching
current interpretation/physical derivation. Unknown layouts remain raw preimages.

An empty committed diff does not establish that no writes were attempted, and a
mapping lookup does not establish an inventory of keys.

## Evidence and local validation

`pnpm test:storage` compiles/executes local Solidity fixtures through Anvil. They
cover byte/array/mapping boundaries, historical proxy upgrades, beacons, clones,
namespaces, and transaction insertion/update/clear ownership. Test processes are
owned and stopped by their suites. Controller tests cover cancellation, races,
endpoint isolation, comparison, shared paths and raw access during metadata loading.

On 28 November 2026 a mainnet hosted diff probe for
`0x78cbd9d75273f29311dcda53fdf9275e13d4c336b4554649a145cd84351969a0`
(block 26513725) returned 108,850 bytes in 180 ms for the trace request alone.
The local browser displayed eight changed slots and their raw before/after words.
These are sampled results, not network-wide archive/performance guarantees.
Controlled Anvil transactions separately validate insertion, update and clearing.

Use `.nvmrc` via `nvm use`, then run storage, affected tracer/network suites,
TypeScript, targeted Next lint and a production build. See
[implementation progress](storage-explorer-progress.md) for outstanding acceptance
work and [the full plan](storage-explorer-plan.md) for all release gates.

The explicit ordered-evidence integration gate is `pnpm test:storage:geth`. It
requires Docker and the official `ethereum/client-go:v1.16.7` image (tested digest
`sha256:fc5cee2ac93202d72af2eacaffbd17a43f6d9316032dc5f3c67663f91d43aa5f`).
The suite creates an isolated `--dev` container with an ephemeral data directory,
random loopback HTTP port and no published P2P ports, then stops/removes it. Ordinary
storage tests skip this explicit Docker gate. Tests exercise no-op/restored writes,
transient writes, caught/ancestor rollback, nested preimages, DELEGATECALL, CALLCODE,
CREATE/CREATE2 and intra-transaction upgrades. A real local transaction with 8,200
SSTOREs returned 8,192 collected events / 139,533 steps / 3,088,773 normalized bytes
in about 1,011 ms including transaction submission and both trace collections.
That is a local workload observation, not a mainnet performance guarantee.

Protocol reference: [Geth built-in tracers](https://geth.ethereum.org/docs/developers/evm-tracing/built-in-tracers).
