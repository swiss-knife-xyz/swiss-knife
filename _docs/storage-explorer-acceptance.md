# Storage Explorer local acceptance audit

Baseline: [implementation plan](storage-explorer-plan.md). Scope: all three local
releases, including the Geth collector and SQLite history service. Production
hosting/DNS, a continuously operated mainnet node and paid provider provisioning
are separate activation work. This audit does not remove any baseline requirement.

Status: **local acceptance completed, 28 November 2026**. The inspector,
transaction evidence and operator-run history implementation are present and
validated locally. This is not production activation or a mainnet-wide service
coverage claim. Evidence and qualification details are recorded in
[progress](storage-explorer-progress.md).

## Requirement coverage

| Plan requirement | Implementation and evidence | Local acceptance |
| --- | --- | --- |
| 1: distinct inspector, transaction evidence and indexed history | Separate controllers/models/transports; `StoragePage`, `StorageTransaction`, `StorageHistory` | Implemented |
| 1: no invented complete mapping inventory or arbitrary assembly support | Explicit typed lookups; traced/indexed origins and coverage; unsupported/raw/manual scopes | Engine/UI checks pass |
| 2: compact shared design, address/name, independent network, block/date | Shared Layout, NetworkSelect, resolver and UTC calendar | Desktop/UTC date and mobile checks pass; latest packed-field check has viewport 390 / page 382 |
| 2: Map/Table/Raw retain selection and reader | Common locations/selected row/session; reader deduplication | Engine/controller pass; production keyboard selection and linked view switching pass |
| 2: packing ruler, unused bytes, exact segment selection | `StorageViews` rightmost low-order bytes, accessible buttons/title and table alternative | Two-byte Aave field selected by Enter at byte 8; mobile scroll remains inside the view |
| 2: search, bounded arrays, mapping keys, breadcrumbs | Search/declaration and array pages of 50; typed inputs, retained paths, member/key/index navigation | Controller search/paging and real encoding fixtures pass |
| 2: derivation and source disclosure | `derivation.ts`, `StorageLocationDetails`; typed key preimage and array/member arithmetic, source provenance | Unit derivation and production disclosure pass (UNI root formula and compiler provenance) |
| 2: independent loading/zero/unavailable/partial/error states | Discriminated values, row errors, layout warning/raw fallback, saved-RPC recovery | Controlled failure/cancellation tests pass; browser zero, no-code, legacy layout, unavailable block and manual states pass; shared recovery suite passes |
| 2: bounded public sharing, fragment keys, no RPC secrets | `share.ts`, allowlisted snapshot export and validated offline import | Payload/precision/secret-exclusion checks pass; production nested-key share reload, invalid-fragment error and exported file reimport pass |
| 3: React-independent engine and trace model | `lib/storage` access/decode/schema/reader/evidence models | Tests pass |
| 3: uint256 precision/modulo, declaration identity, provenance and scoped caches | bigint internally; string JSON; code/endpoint/block identities | Bounds, cross-fork, schema and comparison checks pass |
| 4: selective Sourcify v2 with identity/runtime association | Fixed layout route; `sourcify.ts`, `layout.ts` | Saved UNI/PoolManager/DAI, malformed and mismatch checks pass; earlier live UNI pass |
| 4: pin selected state, deduplicate, cancel stale responses and detect reorgs | Reader action/session model and controller generations | Reader/controller tests pass |
| 4: raw/manual during slow provider work | Pinned session published before layout; manual import cancels metadata | Pinned-reader/late-metadata regression passes; actual legacy fallback, raw read and manual interpretation controls pass |
| 5: elementary/packed/struct/UDVT decoding | Shared storage decoder, AST underlying-type enrichment | Independent Solidity getters and schema fixtures pass |
| 5: typed nested mapping hashes, packed/nested arrays and multi-slot structs | `access.ts`, `decode.ts` | Actual Solidity/EVM getters pass |
| 5: short/long string/bytes 0/31/32/33, invalid UTF-8 | Decoder preserves raw bytes and bounds previews | Real fixtures pass |
| 5: bounded work, cancellation, partial reads, no failed-read zero | Six concurrent reads; 256/action, 4 KiB preview, deliberate 64 KiB/2,050-word expansion, 4,096 cache words | Reader/controller adversarial and expansion checks pass |
| 6: historical direct/EIP-1967/beacon/EIP-1167 code versus owner | `proxy.ts`; unresolved forwarding keeps explicit raw/manual fallback | Actual upgrade, beacon and clone fixtures pass |
| 6: separate original proxy declarations and implementation scopes | Lazy `owner:` scopes with owner runtime; scope-aware compare/share/namespace handling | Overlapping-scope/share/history/compare controller and real private getter pass; live Aave owner/implementation scope switching passes |
| 6: exact compilation without changing shared explorer behavior | Original verified input/settings/version, dedicated artifact path and worker | Compiler/runtime association tests pass; shared browser worker compiles exact 0.8.28 namespace harness; live DAI fallback runs original 0.5.12 |
| 6: old compiler unsupported output remains raw/manual | No version guessing or source rewriting | Compiler test, real legacy worker and DAI raw/manual browser fallback pass |
| 6: annotated ERC-7201 augmentation and manual scopes | Verified AST, own synthetic layout harness, shared root derivation | Actual annotated EVM fixture/getter and shared-browser-worker namespace structure pass; see smoke boundary below |
| 7: every primary journey, private field and nested mapping | Common inspector paths, manual and verified scopes | Real private getter and nested trace QA pass; production UNI nested mapping, Aave private fields/array, raw/manual/share/compare flows pass |
| 7: snapshot comparison retains distinct historical layouts | `compare.ts`, scope/code-aware controller | Actual proxy upgrade and earlier live UNI comparison pass |
| 7: import/export precision, provenance, no global mapping-key persistence | Versioned bounded manual-layout and offline snapshot imports; code hash/scope in export | Unit/UI offline checks and real browser download/reimport pass with block/code/scope identity |
| 8: metadata and page-specific OG | `app/storage/layout.tsx`, `app/api/og/storage/route.tsx` | Production OG returns 200 image/png (39,634 bytes); both OG/Twitter metadata reference it |
| 8: tool discovery, explorer links, preserve old tool and persistence hub | Central subdomain/catalog registry and contract workspace links | Affected suites, tools modal, old-tool link, Aave explorer context link and mobile width pass; persistence hub returns 200; canonical-host sitemap includes storage.eth.sh |
| 8: focused tests, affected suites, typecheck, lint and production build | `test:storage`, explicit Geth gate and repo working lint invocation | Latest consolidated run recorded in progress |
| 9: native committed diff capability independently verified | Mainnet native prestate diff probe, explicit hosted chain list | Real mainnet 8-slot sample and Geth insertion/update/clearing fixtures pass |
| 9: fixed server-only trace operation; direct saved RPC without public fallback | Storage trace and prestate routes share bounded hosted transport; direct browser collector | Route/transport rejection, secret-sanitization and fork tests pass |
| 9: exact chain/receipt/block/index identity, zero/revert semantics | `transaction.ts` normalized versioned evidence and post-trace checks | Native fixture and mismatch checks pass |
| 9: decoded authoritative final diffs with boundary layouts | `transactionDecode.ts`, `StorageTransactionDecoded`; optional native full-prestate witness | Real intra-transaction upgrade and independent/manual/stale UI tests pass; real mainnet packed final-diff fields decode on both sides |
| 9: unknown boundary context stays raw, call tracer still usable | Missing words/code remain unknown; no block-end fallback; independent Storage changes action | Unit checks and earlier raw mainnet UI pass |
| 10: ordered/intermediate/no-op/restored/rollback writes | Bounded own Geth JS collector, normalized frame ancestry and final-diff reconciliation | Real repeated/restored/caught/root-revert and faulted-child fixtures pass |
| 10: CALL/DELEGATECALL/CALLCODE/CREATE/CREATE2 identities | Storage owner distinct from observed code per frame | Real Geth fixtures pass |
| 10: transient separate; protocol/account-lifecycle partial | TSTORE trace-only; SELFDESTRUCT explicitly partial | Real Geth transient and lifecycle fixtures pass |
| 10: canonical preimages, nested paths and unknown-key provenance | Decode/re-encode/hash-match against scoped layouts, retain raw observations | Real nested mapping fixture, adversarial tests and earlier saved-RPC manual UI pass |
| 10: cap output/work, preserve final diff on detail failure | Fixed step/write/hash/frame/memory/code limits and partial status | Real 8,200-write transaction retains 8,192 events and authoritative final value; measured ~3.09 MiB/~1 second locally |
| 11: concrete local history data-source choice | Operator-owned Geth native diff + optional bounded journal, SQLite WAL/FULL sync | Real Geth → CLI → DB reopen workflow passes |
| 11: opt-in owners, explicit chain/source/finality/coverage/gaps | Immutable config, full-block traversal, checked canonical anchors, bounded ranges | Source isolation/gaps/shortened-head fixtures pass |
| 11: atomic resumable/idempotent backfill and reorg rollback | Per-block commits, durable job state, cascading orphan removal | Interrupted/restarted/idempotent and real canonical rewind/replacement tests pass |
| 11: raw preimages/layouts/derived labels stored separately | Independent tables and transactional relabeling without replay | Label correction, cancellation rollback and restart checks pass |
| 11: paged slot changes/keys, explicit origin and pending backfill | Fixed read-only API with revision/filter-bound cursors, selected-RPC canonical verification | >50-record DB test, cursor-page verification/previous-next UI test and fixed API tests pass; real three-block production history QA passes |
| 11: cost/retention/coverage limits measured honestly | Local named fixtures, measured DB/query/backfill; operator guide cost model | Local cost is measured zero paid RPC fees; mainnet throughput, retention, monthly bill and SLA remain unmeasured activation decisions |

Constants/immutables are optional supplementary data in the baseline. Vyper,
unverified symbolic inference, arbitrary assembly completeness, diamond/EIP-7702
adapters and simulation are explicitly later extensions, not accepted capabilities.
Persistent layout caching is optional; the initial bounded session/in-memory
cache decision was preserved. A hosted custom-JS tracer is not claimed: the real
provider rejected it, and detailed collection uses an explicit saved Geth source.

## Evidence boundaries and activation work

- Namespace acceptance combines an independently executed annotated Solidity
  fixture/getter, the actual shared browser worker compiling the generated
  namespace harness, and strict source/code association tests. The live mainnet
  smoke matrix did not include a fully annotated deployment. The temporary worker
  QA page was removed; no verification bypass or synthetic provider is shipped.
- The final default production-mode browser pass shows no history section when
  `STORAGE_HISTORY_DB` is absent. Request-time capability tests cover configured
  instances without exposing their DB path. Actual configured history was exercised
  against a local Geth/SQLite source in the earlier production-mode run.
- Current read/layout smokes are UNI, Aave V3 Pool and DAI. Transaction decoding uses
  the recorded native mainnet sample. Historical availability and tracing support
  are per RPC; these samples do not guarantee every block, address or network.
- All storage tests, the explicit real-Geth suite, affected networks/tracer/tabs/
  explorer suites, typecheck, targeted lint and production build pass. A broader
  parameter-widget suite found two Bps conversion assertions failing in unchanged
  files (176 other tests passed); this is disclosed, not counted as a green full
  repository suite. Those files and their widget owners have no diff in this work.
- Local measurements establish correctness, bounds and fixture costs. Mainnet node
  provisioning, retention/throughput sizing, paid RPC plans, monthly operating cost,
  public history coverage and hosting/DNS activation remain explicit operator and
  deployment decisions. No production history service or SLA is claimed.
- No commit, push, deployment or DNS change was performed. The original research
  gallery/manifest remain the visual reference; no copied third-party extractor or
  custom node binary was incorporated.
