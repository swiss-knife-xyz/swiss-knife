# Storage explorer implementation plan

Baseline plan: 28 November 2026. Local implementation has since begun; see [implementation progress](storage-explorer-progress.md) and [acceptance audit](storage-explorer-acceptance.md) for current status. The proposed paths and release boundaries below describe the original plan. Production activation remains separate.

Build `storage.eth.sh` as a storage inspector that makes physical slots understandable through named variables, byte packing, typed values and navigable access paths. Use the existing ETH.sh design and shared controls, with evm.storage's Map, Table and Raw views as the interaction reference.

The first release should work without a dedicated node or indexer. It should inspect supported verified Solidity layouts, resolve common proxies, query user-supplied mapping keys, traverse arrays and structs, and inspect historical snapshots when the selected RPC supports them. Transaction changes and indexed history follow as separate releases with their own infrastructure gates.

## 1. Product scope and release boundaries

| Capability | Release 1: inspector | Release 2: transaction evidence | Release 3: indexed history |
| --- | --- | --- | --- |
| Map, Table and Raw views | Included | Reused | Reused |
| Named variables and packed values | Included for supported layouts | Decode changes through layouts | Decode indexed changes |
| Structs and nested arrays | Included, loaded on demand | Decode touched paths | Browse indexed paths |
| Mapping lookup | User supplies typed keys | Recover keys observed in a transaction | Search observed keys within indexed coverage |
| Historical state | Selected block or date, RPC permitting | Exact transaction boundary where tracing supports it | Indexed changes with transaction references |
| Compare two blocks | Included for selected variables and keys | Separate from transaction comparison | Can link into indexed history |
| Raw fallback and manual layout import | Included | Preserve raw changes | Preserve raw history |
| Standard proxy support | Direct, EIP-1967, beacon and EIP-1167 adapters | Executed code and storage ownership per frame | Historical code identity tracked |
| ERC-7201 namespaces | Supported annotated namespaces plus explicit manual scopes | Use supported scopes to decode evidence | Index scope identity with changes |
| Arbitrary assembly, diamonds and EIP-7702 | Explicit unsupported/partial scope; raw/manual inspection available | Separate adapters after the base evidence model | Only advertise indexed support after validation |
| Vyper and inferred unverified layouts | Later extensions | Later extensions | Later extensions |
| Simulation with storage changes | Later extension | Possible after trace backend evaluation | Independent of indexing |

The launch promise is “inspect storage at a selected state.” Do not promise automatic enumeration of every used slot, every mapping key, or complete variable history in Release 1. A mapping root contains no key list, and scanning consecutive slots is not a storage inventory.

### Primary user journeys

1. Paste a contract address or supported name, select a network, and inspect named variables with decoded values.
2. Click a packed segment to see its byte range, raw slot word, exact value and storage location.
3. Expand `balances`, enter an address using the existing address input, and inspect `balances[address]`.
4. Expand a nested mapping, struct or array without leaving the current contract; navigate back through a path breadcrumb.
5. Select a past block/date or compare two snapshots of the same variable or supplied mapping entry.
6. Open an unverified or unsupported contract and inspect raw slots immediately; import a layout or add an explicit scope when available.
7. Follow a contract explorer link into storage inspection, or a storage transaction reference into `trace.eth.sh` once transaction evidence ships.

## 2. UI and navigation

### Page structure

- Reuse the shared tool layout and compact ETH.sh styling, typography, spacing, address controls and network selector.
- Put address/name, network, block selection and Inspect at the top. Keep the selected network independent of wallet state and other tools.
- Show a compact contract summary with storage address, resolved code address, contract name, selected block and layout provenance. Proxy and namespace details expand on demand.
- Default to Map. Offer Table and Raw next to it; switching views retains the selected variable, expanded paths, mapping keys and snapshot.
- Put variable search and scope selection above the result. Search filters the known layout; it must not trigger an unbounded read of nested storage.
- Use the evm.storage byte ruler from byte 32 on the left to byte 0 on the right. Occupied segments select the corresponding table row and inspector; unused bytes remain visible.
- Keep Map labels readable for small packed values: use a short label or marker and show complete details on selection/focus. Tooltips must also work with keyboard focus.
- Table columns: variable/path, type, slot, byte offset/size and value. Collapse large gaps and array spans rather than allocating one DOM row per possible slot.
- The selected-value inspector shows typed controls, exact raw bytes, the physical slot/byte range and copy actions. Put slot derivation and source details behind a disclosure.
- On narrow screens, show the inspector below the selected item. Preserve a usable horizontally scrollable map/table and a keyboard-accessible list alternative.
- Add a snapshot comparison mode with before/after values and explicit block identities. Never label this complete history.

### Containers and read states

Mappings render typed key inputs and an explicit lookup action. Each successful lookup adds an entry to the current session with its full typed path. Nested mappings request the next key only when needed. Arrays show length where known, index/range inputs and paging. Structs expose members. Dynamic strings/bytes show a bounded preview and a deliberate Load more action.

Model these states independently: layout loading, layout unavailable, layout partially supported, value not read, value loading, value available, value unavailable, read limit reached and RPC failure. A successful zero value is a value, never a missing-data placeholder. Unknown container size is not zero length.

Constants and immutables can appear in a separate supplementary section when trustworthy source/bytecode data is available. They must not acquire invented persistent storage locations or block the first release.

### Addressing and sharing

Use `/storage` locally and `https://storage.eth.sh/` in production. Proposed URL fields are `chainId`, `address`, `block`, `view`, `scope` and a versioned selected path; a comparison adds `compareBlock`. Resolve names to addresses before creating a canonical share link.

Use a URL fragment for selected paths containing user-entered mapping keys, keeping them out of ordinary server requests and metadata. Store only public chain/address/block/view in query parameters. Bound and validate fragment data. Never serialize custom RPC URLs, credentials, imported layout contents or endpoint identities into a share link. A link to a custom chain requires the recipient to configure that chain separately. Large selections and imported layouts use a JSON export rather than an oversized URL.

## 3. Shared implementation architecture

Keep the decoder and access planner independent of React, provider APIs and presentation. Keep the storage evidence model independent of the existing normalized call tree.

```text
Address + network + target block
                 |
          Read session identity
                 |
       Historical code resolution
                 |
           Layout resolution
                 |
        Typed access path planner
                 |
       Deduplicated bounded slot reads
                 |
          Storage value decoder
                 |
       Map / Table / Raw / Inspector

Later: transaction evidence -> physical slot changes -> same decoder
Later: indexed changes and preimages -> history/discovered-key views
```

### Proposed files and responsibilities

These paths are a proposed implementation split, not files already present.

| Area | Proposed files | Responsibility |
| --- | --- | --- |
| Domain model | `lib/storage/model.ts`, `schema.ts` | Layouts, scopes, typed paths, physical locations, read results and validation |
| Layout providers | `lib/storage/layout.ts`, `sourcify.ts`, `compiler.ts`, `namespaces.ts` | Source acquisition, normalization, provenance and scope augmentation |
| Code resolution | `lib/storage/proxy.ts` | Block-bound storage owner and code identity, with bounded proxy adapters |
| Access planner | `lib/storage/access.ts`, `mapping.ts`, `arrays.ts` | Slot/offset arithmetic and required read dependencies |
| Reader | `lib/storage/readSession.ts`, `reader.ts`, `cache.ts` | Snapshot pinning, slot deduplication, scheduling, cache identity and cancellation |
| Decoder | `lib/storage/decode.ts` | Scalars, packing, structs, arrays, bytes/string representations |
| Sharing | `lib/storage/share.ts` | Validated links and versioned JSON imports/exports |
| Provider route | `app/api/storage/layout/route.ts` | Fixed metadata provider access; accepts identity, never a user RPC URL |
| Page | `app/storage/page.tsx`, `StoragePage.tsx`, `layout.tsx` | Tool entry, state ownership and metadata |
| UI | `components/storage/*` | Map, table, raw view, path navigation, key input, value inspector and comparison |
| Trace extension | `lib/storage/trace/*`, `app/api/storage/trace/route.ts` | Later, separately bounded storage evidence and transport |
| Validation | `vitest/vitest.storage.config.ts`, storage fixtures | Focused engine, provider, state and component checks |

Start with fewer files where responsibilities remain small; preserve these boundaries rather than creating empty abstractions. Do not introduce a generic plugin framework for three concrete layout sources.

### Model invariants

Represent slots and lengths with `bigint` internally and validated decimal/hex strings in persisted JSON. Never convert arbitrary slots or array lengths to JavaScript `number`. Validate uint256 bounds and perform specified slot arithmetic modulo the EVM slot space.

The core model needs:

- Layout identity: compiler/input identity, code identity, provider and match quality.
- Scope: root storage or named namespace, root slot, provenance and supported coverage.
- Declaration/type graph: slot, byte offset, byte size, encoding and container relationships. Represent unsupported types explicitly.
- Access path: declaration identity followed by typed mapping keys, array indices and struct members. Identify members by declaration identity as well as label so duplicate names do not collide.
- Physical location: storage address, slot and byte span. One slot can serve multiple displayed fields.
- Value result: discriminated status, raw evidence, typed value, provenance and truncation information.
- Read session: chain, opaque endpoint identity/generation, block number/hash, storage owner and code identity. Endpoint secrets never become display/export fields.

## 4. Milestone 1: layout acquisition and read identity

### Work

1. Implement strict validation and normalization for the supported Solidity storage layout schema. Reject malformed offsets, missing referenced types, excessive nesting and oversized imports before decoding or rendering.
2. Add a selective Sourcify v2 lookup for `storageLayout`, `compilation` and available code-resolution hints. Validate returned chain/address/runtime match and retain match quality.
3. Keep the new layout artifact path separate from the existing explorer-shaped metadata response. Reuse its verified-provider helpers and error handling without discarding compiler settings or changing ABI callers.
4. Create a read session after saved custom-chain settings load. Verify chain identity and resolve the target block once. Pin reads to its hash where supported; for number-pinned reads, check that the block hash remains consistent and discard mixed/reorganized results.
5. Establish code identity using RPC data from that session. Provider metadata for a public deployment must not silently become verified layout data for different code on a saved fork. Validate the code association, including any supported linking/immutable transformations; if it cannot be established, retain raw mode or label a manual association explicitly.
6. Cache immutable layout artifacts separately from proxy resolution and values. Bind values to endpoint identity, storage address and block hash. Use session-scoped caching initially; persist layout artifacts only through a validated, versioned schema.
7. Return raw mode as soon as an automatic layout cannot be used. Missing layout is a recoverable capability outcome, not a fatal page error.

### Acceptance criteria

- The saved UNI and PoolManager responses normalize to stable layouts with provenance.
- DAI's saved null layout produces an explicit unavailable-layout result, never an empty-state claim about its storage.
- Wrong-chain/address responses and unsupported/malformed payloads are rejected.
- Changing network, endpoint or inspected address cancels pending work and prevents stale results from appearing.
- A same-chain-ID fork cannot reuse incompatible public deployment metadata or public-chain values as verified state.

## 5. Milestone 2: storage access and decoding engine

### Work

1. Decode supported elementary values with correct byte offsets, signed interpretation and fixed-bytes ordering. Preserve raw bytes for every result.
2. Derive struct member locations recursively, including several fields in one slot and structs spanning slots.
3. Implement type-aware mapping hashing, nested mappings, and the special unpadded key representation for dynamic `string`/`bytes` keys. Reuse typed inputs through an adapter; do not generalize the existing uint256-only mapping helper.
4. Implement fixed/dynamic arrays, packed elementary arrays, nested arrays and arrays of multi-slot structs. Respect storage packing boundaries between elements.
5. Decode short and long bytes/strings at their base slot; load additional data lazily. Preserve bytes when text is not valid UTF-8.
6. Add a dependency-based read planner: dynamic length/base reads first, child slots only when requested, identical slot requests coalesced across views.
7. Add bounded concurrency, cancellation, partial results and explicit per-action budgets. A rejected or failed read must not erase other successful results.

### Proposed initial budgets

These are implementation defaults to validate against fixtures and provider behavior, not measured performance promises: 6 concurrent reads, 50 array items per page, 256 unique slot reads per explicit action, 4 KiB initial dynamic-byte preview and a 64 KiB expanded preview ceiling. Add a total rendered-node/depth budget and bound manual raw ranges before allocation. Do not silently truncate; show the remaining range or limit reached.

Use shared RPC transport policy. JSON-RPC batching may be added where compatible, but batching must preserve the same session and per-call errors. Ordinary Multicall is not an implementation of arbitrary contract storage reads.

### Acceptance criteria

- Compare decoded values against independently generated Solidity/EVM fixtures, not an encoder written from the same decoding logic.
- Cover address/bool/signed packed fields, fixed bytes, enums/underlying types where known, structs, nested mapping key types, packed arrays and strings/bytes of lengths 0, 31, 32 and 33.
- One physical slot shared by several displayed fields is fetched once per snapshot cache miss.
- Malicious lengths, huge ranges and deeply nested layouts cannot allocate unbounded work.
- A successful zero read, unavailable historical state and an unsupported type remain distinguishable.

## 6. Milestone 3: proxies, namespaces and compilation fallback

### Proxy work

Implement bounded direct/EIP-1967 implementation, EIP-1967 beacon and EIP-1167 code resolution adapters. Detect loops, absent code and unsupported forwarding patterns. Resolve pointer/beacon state at the selected block, and fetch code/layout for the implementation while reading values from the storage owner. Treat Sourcify proxy resolution as a hint unless independently tied to the selected state.

Present supported proxy scopes and the original proxy's own storage without silently merging overlapping declarations. A byte range may have several interpretations; retain scope identity. Mark unknown proxy patterns for explicit manual inspection rather than assuming that the visible contract is its own implementation.

### Layout fallback work

Use this order: valid Sourcify artifact; exact verified source compilation where supported; explicit manual layout import; raw fallback. Manual import must also be available directly, without waiting for every automatic provider to fail.

Reuse `lib/solidity/verifiedContractServer.ts`, verification provider adapters and the compiler worker. Preserve the exact compiler version, entry contract, complete source input and relevant settings. Request `storageLayout` and AST only for this flow. Retain the artifacts through typed worker output rather than forcing the general explorer to compile contracts. Run fallback compilation once per validated input identity, with cancellation and bounds; do not guess versions from pragmas or silently upgrade old source to a newer compiler.

An old compiler that cannot emit the layout remains unsupported by this fallback. Keep DAI as an explicit example of the distinction between verified source and available layout; a legacy extractor is a later task.

### Namespace work

Support standard `@custom:storage-location erc7201:...` declarations through AST-backed discovery and a validated compiler/OpenZeppelin extraction path, following the approach studied in evm-storage.codes. Reuse `getERC7201StorageSlot` for roots. Treat namespace extraction as augmentation, separate from the ordinary layout. Check dependency compatibility and licensing before choosing the extraction library.

Compile transformed/instrumented input only to recover namespace structure; bind it to the original verified source identity and never describe its changed bytecode as the deployed runtime match. Preserve compiler-provided custom layout bases without applying them twice.

Allow an advanced manual scope with an explicit root and imported struct layout, labelled user supplied. Arbitrary assembly roots and unannotated diamond storage do not become verified namespaces just because their root formula looks plausible.

### Acceptance criteria

- A local proxy upgrade fixture shows different implementation layouts at two blocks while reading the proxy's own values.
- Implementation-address reads cannot accidentally substitute the implementation's own storage for proxy storage.
- Beacon/minimal proxy fixtures resolve correctly; loops and unsupported patterns stop predictably.
- An annotated ERC-7201 fixture exposes its namespace and decodes packed members at the derived root.
- Ordinary root storage and namespaces remain separate navigable scopes.
- Exact compilation preserves existing compiler behavior; unavailable output stays raw/manual.

## 7. Milestone 4: complete interactive inspector

### Work

Build the page and views from the common model. Reuse `NetworkSelect`, name resolution, `HistoricalQuery`, input components, `ParamValue`, `TreeBranchHeader`, address book, copy controls and custom-RPC recovery. Adapt them at their existing ownership boundaries; do not place storage-specific behavior inside the generic ABI decoder.

Connect map segments, table rows, raw words and the inspector to one selected path. Keep expansion distinct from selection, following the tracer's existing interaction pattern. Retain user's mapping lookups when switching views; clear or revalidate snapshot-dependent results on a changed read session.

Provide manual raw slot/range controls plus EIP-1967/ERC-7201 presets using the same reader. Source layout availability must not gate raw reading. In raw mode, any user-selected interpretation is labelled as an interpretation, not inferred verified type data.

Implement block/date selection, two-snapshot comparison and export. Compare physical locations and decoding contexts, preserving both layouts if a proxy upgrade changes interpretation. Containers are compared for the explicitly requested members/indices/keys only; report that scope. Two equal snapshots do not imply no intervening changes.

Validate share/import payloads, preserve bigint precision, include block and layout provenance in exports, and exclude endpoint credentials. Do not persist mapping key history globally by default; session retention is enough for Release 1.

### Acceptance criteria

- All primary inspector journeys work end to end, including a private variable and a nested mapping entry.
- Map/Table/Raw switches preserve selected path and do not refetch already cached slots.
- Packed segments select exactly the correct field and byte span.
- Loading, partial layout, no code, layout unavailable, historical-state failure, rate limit and saved-RPC recovery have usable rendered states.
- Keyboard navigation and mobile layout support inspection without hover.
- Changing endpoint, block, chain or address cannot display mixed-session values.
- A reload of a valid public share link restores the selected contract/snapshot/view/path. Malformed fragments produce a useful error rather than an exception.

## 8. Milestone 5: launch integration and Release 1 gate

### Repository integration

- Add page-specific metadata in `app/storage/layout.tsx` and an OG image in `app/api/og/storage/route.tsx`, wired to both Open Graph and Twitter cards.
- Register the tool in `subdomains.js`, `data/subdomainToInfo.ts`, `data/toolCatalog.ts` and the repository's actual discovery/navigation/sitemap owners found during implementation.
- Add contract explorer links into storage inspection with the selected network/address. Preserve the current explorer's ABI, read/write and slot-query behavior.
- Keep `storage-slots.eth.sh` available during the first launch. Make the new Storage Explorer discoverable alongside it and link the old page to it. Consolidate/redirect only in a later scoped change after checking old URLs and feature parity; avoid a blind subdomain rename.
- Keep the separate `/_storage` persistence hub and provider bypass intact.
- Configure the production subdomain through the existing hosting setup as a distinct deployment step after local acceptance.
- Write `_docs/storage-explorer.md` describing supported layout/proxy/namespace cases, error behavior, caching and provider requirements.

### Validation gate

Use the `.nvmrc` runtime with `nvm use` before development, build or test commands. Add a focused `pnpm test:storage` script and run it with `pnpm exec tsc --noEmit`. Run `pnpm test:networks` for shared network changes and the affected contract, compiler, cache or tracer suites for changes to those shared owners. Run targeted ESLint through the repository's working invocation rather than assuming the existing `next lint` script is usable. Run the production build before release.

Automate storage-engine correctness and consequential state isolation. Browser-check the actual interaction flows at desktop/mobile sizes. The research screenshots guide information hierarchy and packing behavior; final visuals should use ETH.sh's design.

Use saved provider responses for deterministic tests and a small, separate live smoke matrix for current reads and archive capability. Live fixtures are evidence, not permanent network guarantees. Prefer local EVM fixtures for controlled proxy upgrades, namespace and boundary cases.

Release 1 is ready when known-layout inspection, raw fallback, typed containers, standard proxy adapters, supported ERC-7201 namespaces, historical selection, scoped comparison and sharing all pass these gates. Record unsupported cases clearly. Do not activate a history tab that has no real history source.

## 9. Milestone 6: committed transaction storage changes

Start with a provider capability experiment using representative successful, reverting, proxy and zero-clearing transactions. Test `prestateTracer` diff mode or provider equivalents through actual requests. Existing `callTracer` coverage and `rpc_modules` output do not establish storage-diff support. Record supported chain IDs and transport restrictions centrally.

Add a separate, bounded storage trace endpoint accepting only chain ID and transaction hash. Reuse server-only credential handling, fixed provider hosts, identity checks, timeouts and concurrency gates. Saved custom RPC requests stay direct in the browser without public fallback. Do not turn `/api/trace` into an arbitrary method/URL relay.

Create a versioned `StorageTransactionDocument` with transaction/block identity, storage addresses, physical slot changes, known before/after values, layout associations and completeness. Decode the authoritative final diff through the shared engine. Handle new and cleared slots according to the specific provider format; omission is not universally equivalent to an unknown value or zero.

Add a Storage changes view to the existing tracer and a transaction entry path in the inspector. Keep transactions decodable in raw form when layouts are unavailable. A reverted transaction may have no committed storage diff; this must not be reported as a failed trace or proof that no writes were attempted.

Acceptance: real supported-provider requests and controlled fixtures agree on before/after values; delegate storage ownership is correct; zero insertion/clearing and missing layouts remain readable; unsupported providers leave the existing call trace working. Layout identity at the transaction boundary must account for upgrades inside the block; where it cannot be established from available evidence, keep the result raw or explicitly unresolved.

## 10. Milestone 7: ordered writes and mapping preimages

Evaluate bounded custom tracing before considering a dedicated node. Capture relevant hashing inputs and storage operations, their frame/code/storage identities and success/rollback outcomes. Use committed diffs as the final-state check, and keep ordered write attempts as separate evidence.

The evidence model must distinguish intermediate, no-op, restored and reverted writes. Include `CALL`, `DELEGATECALL`, `CALLCODE`, creation and nested/root rollback semantics. Treat transient storage as a separate trace-only location space. Do not infer execution order by combining unordered diff rows with log positions.

Match captured preimages to supported layout-derived hashes and access paths. Candidate keys from calldata, logs or source constants need provenance and verification against the resulting slot; an address-shaped word is not proof of a mapping key. Handle nested preimages and explicitly mark unresolved accesses. Transaction-observed keys remain scoped to that evidence, not a complete contract key set.

Avoid fetching giant opcode traces into the browser by default. Define collection/output limits, discard stale UI work, and return final diffs with a clear partial-evidence state if detailed collection exceeds limits. If custom JS tracing is unsupported or slow for target workloads, benchmark a native Reth extension as an infrastructure proposal rather than a hidden prerequisite.

Acceptance: fixture coverage for repeated/restored writes, reverted descendants, intra-transaction upgrades, nested mapping preimages and transient writes; real large-transaction benchmarks for bounded response size and elapsed time. Treat SlotScan's performance claims as hypotheses for our workload, not acceptance numbers.

## 11. Milestone 8: indexed history and discovered keys

This milestone needs a concrete data-source decision before implementation: a provider with verified slot-history/preimage coverage, or our own node/indexing pipeline. Benchmark candidate coverage, retention, backfill throughput, query latency and recurring cost against a small named set of contracts. Select chain IDs explicitly; do not promise all networks from the shared selector.

If operating an indexer, start with opt-in contracts and track canonical block hashes/checkpoints, coverage ranges, backfill progress, slot changes, transaction/write identity, code associations and observed preimages. Make backfill resumable and idempotent. Roll back orphaned indexed blocks and retain a clear finality policy. Cache derived variable labels separately so correcting a layout does not require replaying the chain.

Add a variable history view with paged transactions and before/after values, and a discovered-key browser with origin/coverage. Persist key preimages with source and type interpretation; a hashed slot can be indexed even when its logical key is unresolved. Show start/end blocks, gaps and pending backfill beside history results. Logs and external transaction lists can help find candidates, but do not establish complete slot history or internal execution coverage.

Acceptance: backfill/restart/reorg tests, known-fixture transaction reconciliation, explicit gap handling and measured operational cost. Complete means complete within a stated indexed range and supported analysis, not all theoretical keys or all chains.

## 12. Suggested implementation change sequence

Each change should be reviewable and leave existing tools usable. Shared engine work precedes a polished interface; a development-only vertical slice can exercise integration before public navigation is added.

| Change | Deliverable | Depends on |
| --- | --- | --- |
| 1 | Validated storage models, fixture contracts and selective layout provider | Research |
| 2 | Snapshot/endpoint identity, raw reader, deduplication and cancellation | 1 |
| 3 | Elementary/packed values and struct engine | 1–2 |
| 4 | Typed mappings, arrays and dynamic bytes/string access | 3 |
| 5 | Historical standard-proxy resolution and identity-safe caching | 2–4 |
| 6 | Exact compiler fallback, supported namespace extraction, manual import | 1, 3–5 |
| 7 | Integrated Map/Table/Raw inspector and key/path navigation | 2–6 |
| 8 | Historical comparison, share/export and rendered-state QA | 7 |
| 9 | Metadata, OG route, discovery, explorer links and Release 1 checks | 8 |
| 10 | Storage-diff capability experiment, transport and transaction changes UI | Release 1 |
| 11 | Bounded ordered evidence/preimages and tracer integration | 10 |
| 12 | Provider/node decision, indexed history and discovered-key browser | 10–11 plus infrastructure decision |

Do not assign a fixed delivery date before the decoder/proxy/namespace fixtures and storage-diff provider experiment establish their actual constraints. Release 1 is a bounded application feature; indexed history is an operational service with a different maintenance commitment.

## 13. Reference material and decisions to preserve

- [Research findings](research/evm-storage/feasibility.txt), [screenshot gallery](research/evm-storage/gallery.html), [source manifest](research/evm-storage/sources.json), and [saved Sourcify responses](research/evm-storage/evidence/).
- [Sourcify API](https://docs.sourcify.dev/docs/api/) for verified layout artifacts. The research's three API responses are saved observations, not guaranteed future availability.
- [Solidity storage layout](https://docs.soliditylang.org/en/latest/internals/layout_in_storage.html) for compiler encoding rules.
- [Geth tracers](https://geth.ethereum.org/docs/developers/evm-tracing/built-in-tracers) for the distinction between call traces, committed diffs and detailed execution evidence.
- [Wavey's article](https://wavey.info/posts/2025/reverse-engineering-evm-storage/) and [SlotScan repository](https://github.com/wavey0x/slotscan) for storage decoding, namespace and trace-journal reference cases. Confirm copying permission before reusing code; retain ETH.sh's shared TypeScript architecture.
- [evm-storage.codes](https://github.com/GianfrancoBazzani/evm-storage.codes) for namespace extraction and graphical layout approaches. Evaluate library/API compatibility and copying terms during the namespace milestone.
- [Original storage layout extractor](https://github.com/duneanalytics/storage-layout-extractor) as an optional future approximate-layout provider, with its AGPL licensing and modern opcode coverage assessed before adoption.

Defaults chosen in this plan: complete verified inspector first; Solidity first; current RPC catalog for ordinary reads; explicit capability checks for archive/tracing; no dedicated node/indexer for Release 1; no arbitrary assembly completeness claim; no change to the shared persistence hub; old Storage Slots tool remains available through the first launch.
