# Shared networks

`data/networks.ts` owns network definitions, display names, icons, explorer metadata,
ERC-3770 aliases, retirement filtering, and RPC endpoint policy. `data/common.ts`
re-exports it for compatibility; add new configuration to `networks.ts`.

## Adding or updating a network

1. Reuse a viem definition in `chainDefinitions`, or define a missing chain in
   this module. Chain IDs are the identity; aliases must refer to the same ID.
2. Add local artwork in `chainIcons/` and map it in `iconFamilies`.
3. Set public endpoint overrides in `publicRpcOverrides` when needed. Add a
   `NEXT_PUBLIC_*` environment override in `chainIdToCustomRpcUrl` if supported.
   Client-configured endpoints are public to the browser; server credentials must
   stay in server modules.
4. Update the relevant tool's support mapping only when that tool supports the
   network (verification providers, Uniswap deployments, bridge support, etc.).
5. Retire networks in `data/retiredChains.ts`; shared lists exclude those IDs.

`directoryNetworks` holds existing directory-only identities. These do not
implicitly enable RPC tools or wallet switching. API-backed tools may also have
provider-only networks; use their supplied identity as a fallback for unknown IDs.

## Selectors

Use `NetworkSelect` for standard network dropdowns. Flat option lists automatically
use Mainnets and Testnets groups; empty groups are hidden. Explicit provider groups
retain their ordering. Saved Custom networks always appear above them:

```tsx
const [chainId, setChainId] = useState(1);
<NetworkSelect
  ariaLabel="Source network"
  chainId={chainId}
  onChange={setChainId}
  networks={[1, 8453]}
/>;
```

Omit `networks` for the full RPC-supported catalog. Pass an explicit allowed list
for protocol/provider restrictions. The component owns no selected-network state,
wallet switching, fetching, URL state, or persistence. Each tool retains its own
state and side effects. Existing option-shaped form/URL state can use
`selectedOption` / `setSelectedOption` without changing serialization.

Use `getNetworkOptions` or `getGroupedNetworkOptions` when supplying grouped or
provider-specific options. Known IDs get their shared name and icon; unknown
provider networks retain their supplied name. Preserve provider slugs in the API
support mapping and translate them at the API boundary (see CoW verification).
Display-only provider names and testnet logo families are also owned here; they
do not enable RPC access. Select options without verified artwork use a neutral
network icon instead of leaving an empty logo slot.

Wallet switching remains with RainbowKit. Specialized bridge pickers and directory
cards retain their behavior but use shared identity helpers. Network filters that
only filter a directory should not change the wallet or another tool's network.

## RPC access

- `getPublicClient(chainId)` for normal viem reads.
- `getRpcTransport(chainId)` for wagmi transports, sharing the same endpoint order
  and fallback policy as public clients.
- `getEthersProvider(chainId)` for integrations that require ethers; it uses the
  same endpoint policy. Browser reads delegate to the saved-settings-aware viem
  client; server reads use a fallback provider with quorum 1.
- `getRpcUrlsForChain(chainId, "public")` for the read-only RPC Console allowlist.
  This deliberately excludes environment-configured endpoints.
- Explicit user-entered RPC testing and server-only credentials remain explicit
  exceptions. Do not use a guessed/default network when an ID is unsupported.

For automatic fallback, Ethereum tries dRPC, PublicNode and Tenderly before
the chain default. Configured environment URLs still come first. An HTTP 429
pauses that endpoint for 30 seconds or a positive Retry-After delay capped
at five minutes. Clients share cooldowns in memory within a browser tab or
server runtime. The next request after expiry tries the usual order again.
Single-endpoint selections, including saved forks, remain direct.

### Public transaction tracing

`getPublicClient(chainId, { rpcPolicy: "trace" })` uses the explicit
`publicTraceRpcOverrides` in `data/networks.ts` before the normal public fallbacks.
This policy is for the tracer only; it does not change normal tool reads, wallet
transports, or the public-only RPC Console allowlist. Configured public environment
overrides retain precedence. User-saved RPCs always replace the entire list, so
local forks never fall through to a public trace endpoint.

The direct endpoints cover PulseChain, Cronos, Kaia, Fantom, Telos, and Aurora.
They were checked against real mined transactions and browser CORS on 2026-11-28.
The Tatum endpoints for Cronos, Kaia, and Fantom have an explicit RPC Racer fallback
because direct requests encountered rate limits. The racer also uses public RPCs;
its upstream choice varies, so fallback availability is best-effort.
Kaia/Fantom callTracer responses currently omit receipt logs even with `withLog`;
call-tree support does not establish complete event history. These are public
services with provider-specific availability, historical-state and rate limits.

### Hosted transaction tracing

Storage diffs have their own `alchemyStorageTraceNetworks` capability list in the
same registry. `POST /api/storage/trace` uses fixed `prestateTracer` diffMode and
receipt/block identity checks. Both diffMode and normal prestate were checked
against mined transactions for each listed network on 2026-11-29. Networks that
failed those checks remain excluded; the wider callTracer list does not establish
diff support. Saved endpoints remain direct browser requests without hosted fallback. See `_docs/storage-explorer.md`.

`alchemyTraceNetworks` in `data/networks.ts` is the explicit Alchemy host allowlist.
`preferAlchemyTrace` identifies networks whose public endpoints failed the tracing
audit or omitted logs. Their traces use `POST /api/trace` first; other mapped
networks use it only if their public trace request fails. This server-only
credential exception does not change normal read transports or RPC Console policy.
Normal clients honor catalogued public overrides after any configured public URL.

Set `ALCHEMY_API_KEY` on the server. Do not put this key into a `NEXT_PUBLIC_*`
variable: those URLs are bundled into browser JavaScript. The old production
`NEXT_PUBLIC_MAINNET_RPC_URL` Alchemy setting was removed; ordinary mainnet reads
use the catalogued public endpoint. Other explicitly public overrides remain
supported. Hosted availability also depends on the app's enabled networks/plan.

The endpoint accepts only a chain ID and transaction hash, checks upstream chain
identity, requests a fixed callTracer configuration, bounds bodies and duration,
and returns normalized calls with safe errors. It cannot proxy arbitrary RPC
URLs/methods. Same-origin checks and per-process concurrency/rate gates reduce
accidental abuse; these gates are not a distributed quota or authentication.
User-saved RPC overrides bypass hosted tracing entirely, including local forks.
They stay direct browser requests with no public or hosted fallback.

Known RPC-backed wallet networks are included in the registry; wallet ordering is
kept in `data/chains.ts`. Tool support lists reference network IDs and do not
redefine chain metadata.

## Verification

`pnpm exec vitest run --config vitest/vitest.networks.config.ts` covers shared identity,
retirement filtering, provider restrictions, independent selectors, name/ID search,
configured endpoint precedence, public-only console endpoints, and RPC fallback.
Run the affected tool suites and TypeScript checks when changing the registry.

## User-saved chains and local forks

`NetworkSelect` includes **Add chain** and **Manage** actions. The modal saves the
name, numeric chain ID, RPC URL, native symbol/decimals, and optional explorer URL.
Pasting an RPC URL automatically reads and fills its chain ID, with cancellable
loading indicators on both fields. Saved custom chains appear first in their own
dropdown group. It verifies `eth_chainId` before writing. A chain ID
can have one saved configuration; replacing a built-in ID is disclosed in an info box before saving. Its custom endpoint has **no public fallback**, even for IDs such
as Ethereum's `1`. Removing the saved entry restores the built-in definition.

- `lib/customChains/model.ts`: versioned schema, validation, RPC identity check,
  shared storage reducer, and allowed parent origins.
- `lib/customChains/storage.ts`: local storage on the hub origin, authenticated
  iframe messages elsewhere, and cross-window change notifications.
- `lib/customChains/store.ts`: external React store and browser catalog updates.
- `components/CustomChainModal.tsx`: add, edit, remove, and replacement info UI.
  The shared tool navbar opens this editor as a right-hand drawer from the
  network icon immediately before Address Book. The homepage omits this action.
  The drawer opens to the saved list; Add/Edit reveals the form, and saving
  returns to the list. Rows show chain identity and override status.
  Managing saved networks here does not change any tool's selected network.
- `app/%5Fstorage/page.tsx`: the actual `/_storage` route. A literal `_storage`
  directory is private in Next.js; the escaped segment exposes the existing hub
  component. This is an internal noindex page, not a public tool. App providers
  must be bypassed in storage frames to prevent recursive initialization.

Production uses `https://eth.sh/_storage`, matching the address-book hub pattern.
Chain data lives under `eth-sh:custom-chains:v1`, independently of the address
book. Messages require the expected iframe source and origin; the hub only serves
HTTPS ETH.sh parents (plus loopback development origins). There is no silent
fallback to per-subdomain storage if the shared hub is unavailable.

Browser RPC requests wait for saved settings before resolving their endpoint, so
an existing-ID fork is honored on a fresh page load. Cached viem clients and wagmi
transports follow endpoint changes. Explorer panels reset only when their own RPC
changes; selected networks remain local to each tool.

Saved-RPC connectivity failures are tracked by the shared browser transport and
the RPC Console's direct saved-chain requests. Tool layouts show the failed chain
and endpoint hostname, with **Edit RPC** and **Use public RPC** recovery actions.
The latter explicitly removes an existing-ID override; it is omitted for chains
without built-in public endpoints. Successful requests and endpoint changes clear
the notice. Contract reverts and unsupported RPC methods do not mark an endpoint
offline. Endpoint paths/query strings are never displayed in the recovery notice,
and failures never trigger automatic public fallback.

`CustomChainModal` accepts `initialChainId` to open an existing saved configuration
or prefill built-in chain metadata, preserving endpoint verification and the replacement info box. The tracer uses this entry point from its error banner.

Custom RPC Console reads run directly in the browser, with the existing read-method
allowlist, request/response bounds, timeout, and chain-ID verification. **Never pass
user-entered RPC URLs through the server proxy**: its public allowlist must remain
fixed. Protocol and explorer integrations can still be unavailable for a custom
chain; adding a chain does not deploy contracts or add provider support.

For cross-origin local QA, a development-only `NEXT_PUBLIC_CHAIN_STORAGE_ORIGIN`
can select the shared origin (for example `http://localhost:3210` for tools served
on another localhost port). Different `*.localhost` top-level sites may receive
partitioned iframe storage, unlike same-site production ETH.sh subdomains.

## Name resolution

Reuse `resolveNameToAddress` from `lib/nameResolution.ts` (also re-exported by
`utils`) for forward name lookups. It uses the shared mainnet client: ENS names
and subdomains retain viem's ENS/CCIP resolution, `.gwei` uses the GNS universal
resolver, and `.wei` reads the WNS address record with the full namehash. Contract
addresses live in `lib/nameServiceContracts.ts`; the Gwei tool re-exports its
existing resolver constant for compatibility. Missing, expired, zero-address or
failed lookups return `null`. Do not implement separate name resolvers in tools.

XNS `label@namespace` names call `getAddress(string)` on the mainnet XNS registry.
`lib/xnsName.ts` shares the registry's strict lowercase, 1–20 character label and
namespace validation with address inputs and the homepage omnibox. Trim outer
whitespace, but do not apply ENS normalization or accept malformed XNS names.
XNS has no avatar record; reverse resolution keeps its existing service priority.

`resolveAddressToName` shares the wallet's GNS primary-name reader from
`lib/nameServiceIdentity.ts` and also queries WNS. Priority is ENS, GNS, WNS,
then the existing Base-name fallback. Independent lookups start together;
a result does not wait for lower-priority services. The registries' reverse
functions validate primary-name ownership/forward resolution and expiry.
`getNameAvatar` routes GNS avatars through its universal resolver and WNS through
its avatar text record and the standard ENS avatar parser. `lib/gns.ts` keeps
compatibility re-exports for the wallet identity reader and query key.
