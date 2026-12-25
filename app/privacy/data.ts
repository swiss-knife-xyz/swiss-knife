export const privacyTypes = [
  "Shielded pools",
  "Private payments",
  "Stealth addresses",
  "Confidential tokens",
] as const;
export type PrivacyType = (typeof privacyTypes)[number];
export type PrivacyFilter = PrivacyType | "All";

const shieldedTransfer = {
  privacyType: "Shielded pools",
  sender: "Shielded",
  recipient: "Shielded",
  amount: "Shielded",
} as const;

const stealthPayment = {
  privacyType: "Stealth addresses",
  sender: "Public",
  recipient: "One-time address",
  amount: "Public",
  networks: ["Ethereum"],
  assets: ["ETH", "ERC-20"],
  amountModel: "The sender chooses the amount. The transfer is public.",
  depositFee: "The sender pays network fees to send to a fresh address.",
  transferFee: "No in-pool transfer. Payments settle directly on Ethereum.",
  waitTime: "Allow for transaction confirmation and wallet discovery.",
} as const satisfies Partial<PrivacyProtocolEntry>;

export type PrivacyStatus = "Mainnet" | "Public testnet";

export type PrivacyProtocolSource = {
  label: string;
  href: string;
};

export type PrivacyProtocolEntry = {
  id: string;
  parentId?: string;
  privacyType: PrivacyType;
  sender: string;
  recipient: string;
  amount: string;
  name: string;
  version?: string;
  provider: string;
  status: PrivacyStatus;
  url: string;
  logoDomain: string;
  logoBg?: string;
  accent: string;
  bestFor: string;
  networks: string[];
  assets: string[];
  amountModel: string;
  depositFee: string;
  withdrawalFee: string;
  transferFee: string;
  waitTime: string;
  transferModel: string;
  privacyModel: string;
  cryptography: string;
  compliance: string;
  custody: string;
  userCaveat: string;
  sources: PrivacyProtocolSource[];
};

export type PrivacyProtocolGroup = {
  id: string;
  name: string;
  description: string;
  entries: PrivacyProtocolEntry[];
};

export const externalDashboardLinks = [
  {
    url: "https://private-transfers.pse.dev/",
    fallbackTitle: "Private Transfers Analysis",
    fallbackDescription:
      "PSE dashboard for comparing private transfer systems, fees, constraints, and implementation tradeoffs.",
  },
  {
    url: "https://ethbeat.org/privacy/summary",
  },
  {
    url: "https://shhheth.com/",
  },
] as const;

export const privacyProtocols: PrivacyProtocolEntry[] = [
  {
    id: "tornado-cash",
    ...shieldedTransfer,
    sender: "Deposit link hidden",
    recipient: "Public on exit",
    amount: "Fixed in Classic",
    name: "Tornado Cash",
    provider: "Tornado Cash DAO / immutable contracts",
    status: "Mainnet",
    url: "https://tornadocash.eth.limo/",
    logoDomain: "tornadocash.eth.limo",
    logoBg: "#10231d",
    accent: "#8A9CFF",
    bestFor:
      "Simple deposit-wait-withdraw privacy where fixed-size pools are acceptable.",
    networks: [
      "Ethereum",
      "Arbitrum",
      "Optimism",
      "BNB Chain",
      "Polygon",
      "Gnosis",
      "Avalanche",
    ],
    assets: [
      "ETH",
      "DAI",
      "cDAI",
      "USDC",
      "USDT",
      "WBTC",
      "BNB",
      "MATIC",
      "xDAI",
      "AVAX",
    ],
    amountModel:
      "Classic uses fixed denominations; Nova supports arbitrary ETH amounts and shielded balances on Gnosis.",
    depositFee: "0%.",
    withdrawalFee:
      "Self-withdrawal pays gas. Optional relayer withdrawals include a relayer-quoted fee.",
    transferFee:
      "Classic has no in-pool transfer. Nova shielded transfers pay execution / relay costs.",
    waitTime:
      "No fixed protocol wait, but docs recommend waiting for later deposits to improve anonymity.",
    transferModel:
      "Classic withdraws to a new public address. Nova can transfer part of a shielded balance to another registered shielded address.",
    privacyModel:
      "A commitment enters a shared pool; a later zk proof spends the note without revealing which deposit it came from.",
    cryptography:
      "zk-SNARK proofs, Merkle trees, nullifiers, Pedersen hashing, and MiMC hashing.",
    compliance:
      "No built-in deposit screening. Users still need to evaluate jurisdiction, counterparty, relayer, RPC, and operational risks.",
    custody:
      "Non-custodial; losing the private note or shielded key can mean losing funds.",
    userCaveat:
      "Strongly sensitive to timing, denomination choice, address reuse, and legal / compliance expectations around interacting with mixer contracts.",
    sources: [
      {
        label: "Ethereum.org listing",
        href: "https://ethereum.org/apps/tornado-cash/",
      },
      {
        label: "IPFS UI source",
        href: "https://github.com/tornadocash/ui-minified",
      },
      {
        label: "Core contracts",
        href: "https://github.com/tornadocash/tornado-core",
      },
      {
        label: "Nova contracts",
        href: "https://github.com/tornadocash/tornado-nova",
      },
      {
        label: "Deployments mirror",
        href: "https://docs.tornadocash.eth.limo/general/deployments.html",
      },
      {
        label: "Post-censorship guide",
        href: "https://docs.tornadocash.eth.limo/general/guides/post-censorship/",
      },
      {
        label: "Treasury update",
        href: "https://home.treasury.gov/news/press-releases/sb0057",
      },
    ],
  },
  {
    id: "railgun",
    ...shieldedTransfer,
    name: "RAILGUN",
    provider: "RAILGUN DAO ecosystem",
    status: "Mainnet",
    url: "https://railgun.org/",
    logoDomain: "railgun.org",
    accent: "#33D69F",
    bestFor:
      "Private balances, private sends, and private DeFi interactions after assets are shielded.",
    networks: ["Ethereum", "Arbitrum", "Polygon", "BNB Chain"],
    assets: ["Most ERC-20 tokens", "ERC-721 NFTs", "wrapped base assets"],
    amountModel:
      "Arbitrary token amounts inside encrypted 0zk private balances.",
    depositFee: "0.25% protocol deduction on shield actions.",
    withdrawalFee:
      "0.25% protocol deduction on unshield actions, plus relayer / broadcaster gas premium when used.",
    transferFee:
      "No extra protocol percentage outside shield / unshield. Private transactions still pay relayer / broadcaster gas costs.",
    waitTime:
      "POI wallets currently apply a 1 hour unshield-only standby period for newly shielded funds.",
    transferModel:
      "Send to another 0zk address, unshield to any 0x address, or interact with supported DeFi privately.",
    privacyModel:
      "Private balances are encrypted UTXOs in a shared Merkle tree; transactions appear from broadcasters rather than the user's public wallet.",
    cryptography:
      "zk-SNARK circuits, encrypted UTXOs, nullifiers, Poseidon hashing, and Merkle-tree commitments.",
    compliance:
      "Proof of Innocence checks can prove funds are not from selected public bad-actor lists without exposing balances or history.",
    custody:
      "Non-custodial 0zk keys; viewing keys and spending keys govern private balance visibility and control.",
    userCaveat:
      "Fees depend heavily on chain gas and broadcaster quotes; compliance behavior also depends on the wallet frontend in use.",
    sources: [
      {
        label: "Fees FAQ",
        href: "https://docs.railgun.org/community-faqs/readme/costs-and-fees",
      },
      {
        label: "Getting started",
        href: "https://docs.railgun.org/wiki/learn/getting-started",
      },
      {
        label: "Privacy system",
        href: "https://docs.railgun.org/wiki/learn/privacy-system",
      },
      {
        label: "Shielding tokens",
        href: "https://docs.railgun.org/wiki/learn/shielding-tokens",
      },
      {
        label: "POI",
        href: "https://docs.railgun.org/wiki/assurance/private-proofs-of-innocence",
      },
      {
        label: "Railway standby period",
        href: "https://help.railway.xyz/private-proofs-of-innocence",
      },
    ],
  },
  {
    id: "privacy-pools-v1",
    ...shieldedTransfer,
    sender: "Deposit link hidden",
    recipient: "Public on exit",
    amount: "Public on exit",
    parentId: "privacy-pools",
    name: "Privacy Pools",
    version: "V1",
    provider: "0xbow",
    status: "Mainnet",
    url: "https://privacypools.com/",
    logoDomain: "privacypools.com",
    accent: "#F6C851",
    bestFor:
      "Compliance-screened private withdrawals from approved deposits across supported mainnet pools.",
    networks: ["Ethereum", "Optimism", "BNB Chain", "Arbitrum"],
    assets: [
      "ETH",
      "USDC",
      "USDT",
      "DAI",
      "WBTC",
      "BNB",
      "USDS",
      "sUSDS",
      "wstETH",
      "USDe",
      "USD1",
      "BOLD",
      "yUSND",
      "BSCUSD",
      "other listed assets",
    ],
    amountModel:
      "Asset-specific pools across Ethereum, Optimism, BNB Chain, and Arbitrum with arbitrary partial or full withdrawals.",
    depositFee:
      "Asset-dependent vetting fee. L2BEAT currently lists 0% for several assets, including DAI, USD1, USDT, WBTC, wstETH, USDS, sUSDS, USDe, frxUSD, fxUSD, and wOETH; 0.5% for ETH, USDC, and BOLD. 0xbow terms describe 0.5% as the default vetting fee and note it may change.",
    withdrawalFee:
      "Direct withdrawals have no protocol relayer fee. Relayed withdrawal fees are selected by relayers and capped per asset at 5% or 10%.",
    transferFee:
      "No general private P2P transfer mode in V1; users withdraw, partially withdraw, or ragequit.",
    waitTime:
      "Deposits must be approved into the Association Set before private withdrawal. Privacy Pools docs do not publish a fixed approval timeframe. Excluded deposits can publicly ragequit.",
    transferModel:
      "Private withdrawal from an approved commitment to a public recipient, optionally through a relayer.",
    privacyModel:
      "Only ASP-approved deposits join the anonymity set; withdrawals prove inclusion without revealing the matching deposit.",
    cryptography:
      "Circom / Groth16 circuits, Poseidon commitments, LeanIMT Merkle proofs, nullifiers, and onchain verifiers.",
    compliance:
      "Association Set Provider whitelists approved deposit labels and can remove deposits from the private withdrawal set.",
    custody:
      "Non-custodial commitments. Ragequit preserves recovery but publicly links the original deposit and exit.",
    userCaveat:
      "The ASP and multisig are part of the trust model; a deposit can be excluded from private withdrawal and forced into public recovery.",
    sources: [
      {
        label: "Overview",
        href: "https://docs.privacypools.com/",
      },
      {
        label: "Deposit flow",
        href: "https://docs.privacypools.com/protocol/deposit",
      },
      {
        label: "Withdrawal flow",
        href: "https://docs.privacypools.com/protocol/withdrawal",
      },
      {
        label: "ASP layer",
        href: "https://docs.privacypools.com/layers/asp",
      },
      {
        label: "UI chain config",
        href: "https://github.com/0xbow-io/privacy-pools-website/blob/main/src/config/chainData.ts",
      },
      {
        label: "Docs deployments",
        href: "https://docs.privacypools.com/deployments",
      },
      {
        label: "L2BEAT fees",
        href: "https://l2beat.com/privacy/projects/privacy-pools",
      },
    ],
  },
  {
    id: "privacy-pools-v2",
    ...shieldedTransfer,
    parentId: "privacy-pools",
    name: "Privacy Pools",
    version: "V2",
    provider: "0xbow",
    status: "Mainnet",
    url: "https://v2.privacypools.com/",
    logoDomain: "privacypools.com",
    accent: "#F6C851",
    bestFor:
      "Send privately, swap assets or earn Aave yield inside an approved pool.",
    networks: ["Ethereum"],
    assets: ["ETH", "ppETH", "ppUSDC", "ppUSDT"],
    amountModel:
      "Deposit native ETH or use the router to mint yield shares. USDC and USDT enter as ppUSDC and ppUSDT.",
    depositFee:
      "The published Ethereum configuration lists 0% vetting fees. Yield wrappers take 20% of earned yield.",
    withdrawalFee:
      "The relayer typically charges about 0.1% plus a fixed gas component. Check the live quote.",
    transferFee:
      "The app quotes a relayer fee, typically about 0.1% plus gas, in the asset being sent.",
    waitTime:
      "Private spending requires association set provider (ASP) approval and an onchain update, typically within minutes. Register keys to receive notes.",
    transferModel:
      "Send notes to a registered account, swap privately or withdraw to a public address.",
    privacyModel:
      "Internal transfers hide both parties and the amount. The asset and relayer fee remain visible. Withdrawals reveal the destination and amount.",
    cryptography:
      "Zero-knowledge proofs authorize note spends. Separate keys control spending and viewing.",
    compliance:
      "ASP approval applies to each deposit and the notes derived from it.",
    custody:
      "The user controls the note keys. Yield shares also depend on the wrapper and Aave contracts.",
    userCaveat:
      "A public exit can link funds back to the depositor. Back up your account before depositing.",
    sources: [
      {
        label: "Ethereum deployment",
        href: "https://docs.privacypools.com/deployments/mainnet",
      },
      {
        label: "V1 and V2",
        href: "https://docs.privacypools.com/introduction/v1-vs-v2",
      },
      {
        label: "ASP approval",
        href: "https://docs.privacypools.com/protocol/asp/attestation-flow",
      },
      {
        label: "Relayer fees",
        href: "https://docs.privacypools.com/using/relayer-fees-and-exact-amounts",
      },
      {
        label: "Withdrawals",
        href: "https://docs.privacypools.com/operations/withdraw",
      },
    ],
  },
  {
    id: "veil-cash",
    ...shieldedTransfer,
    name: "Veil Cash",
    provider: "Veil Cash",
    status: "Mainnet",
    url: "https://www.veil.cash/",
    logoDomain: "veil.cash",
    accent: "#7DE2D1",
    bestFor:
      "Base users who want arbitrary ETH / USDC private transfers with built-in screening.",
    networks: ["Base"],
    assets: ["ETH", "USDC"],
    amountModel:
      "Arbitrary ETH and USDC deposits, private transfers, and withdrawals.",
    depositFee:
      "0.3% on deposits, taken in the same deposit transaction in the app. Minimum shielded amounts are 0.01 ETH or 20 USDC after the fee.",
    withdrawalFee: "Withdrawals use Veil's relayer with no extra relay fee.",
    transferFee:
      "Private transfers use Veil's relayer with no extra relay fee.",
    waitTime:
      "Verified users can be instant. 0xbow screening is usually under 15 minutes, can take up to 5 days, and may include a 6 hour holding period.",
    transferModel:
      "Transfer inside the pool to a registered recipient, or withdraw to any Ethereum address.",
    privacyModel:
      "Shielded balances are encrypted onchain UTXOs; operators and third parties cannot see balances or transfers.",
    cryptography:
      "UTXO model with Groth16 zero-knowledge proofs, Poseidon hashing, encrypted UTXOs, and relayed private actions.",
    compliance:
      "Deposits require Coinbase EAS, Binance BABT, Ethos, or 0xbow KYT screening before they enter the pool.",
    custody:
      "Non-custodial keypair derived from wallet signature, passkey, or imported key. Losing the key can lose pool funds.",
    userCaveat:
      "Live ETH and USDC pools were audited in 2026; older fixed-denomination legacy pools had a recovered verifier incident and should not be confused with the current pools.",
    sources: [
      {
        label: "Protocol intro",
        href: "https://docs.veil.cash/",
      },
      {
        label: "How to use",
        href: "https://docs.veil.cash/veil-cash-pools/how-to-use-veil-cash",
      },
      {
        label: "FAQ",
        href: "https://docs.veil.cash/veil-cash-pools/faq",
      },
      {
        label: "Verified users",
        href: "https://docs.veil.cash/intro/verified-users",
      },
      {
        label: "0xbow screening",
        href: "https://docs.veil.cash/intro/verified-users/0xbow-screening",
      },
      {
        label: "Deployments / audit",
        href: "https://docs.veil.cash/technical/deployments",
      },
      {
        label: "SDK",
        href: "https://github.com/veildotcash/veildotcash-sdk",
      },
    ],
  },
  {
    id: "mirage",
    privacyType: "Private payments",
    sender: "Node pays",
    recipient: "Public",
    amount: "Public",
    name: "Mirage",
    provider: "Mirage",
    status: "Mainnet",
    url: "https://www.mirageprivacy.com/",
    logoDomain: "mirageprivacy.com",
    accent: "#F96305",
    bestFor:
      "Sending stablecoins quickly and privately to one or many recipients.",
    networks: ["Ethereum"],
    assets: ["USDC", "USDT", "ETH"],
    amountModel: "Choose the token and amount per recipient or import a CSV.",
    depositFee:
      "The sender pays Ethereum gas to fund the escrow. Mirage quotes one service fee per payment or batch, with a 0.15% base adjusted for liquidity and execution costs.",
    withdrawalFee:
      "No withdrawal fee. Funds arrive directly in the recipient’s wallet.",
    transferFee: "N/A",
    waitTime:
      "The payment form estimates 2–5 minutes. Delivery depends on Ethereum congestion and node liquidity.",
    transferModel:
      "A node pays each recipient from its own wallet and proves delivery.",
    privacyModel:
      "Each incoming payment omits the sender’s funding address and the other recipients. The asset, amount and time of each transfer remain public.",
    cryptography:
      "Encrypted payment instructions and a zero-knowledge proof for each transfer.",
    compliance:
      "The app’s signed quote includes the funding address, assets, amounts and salted participant commitments. After funding, the API screens each address separately and can link it to the same quote.",
    custody:
      "Non-custodial. The sender deploys one escrow per payment or batch.",
    userCaveat:
      "Mirage is in open beta. Its technical FAQ says the protocol has not undergone a formal security audit. Senders can recover the remaining escrow balance when no node has an active reservation. Some older escrows also require a 30-minute wait after funding.",
    sources: [
      {
        label: "Send a private payment",
        href: "https://docs.mirageprivacy.com/learn/getting-started/your-first-private-payment/",
      },
      {
        label: "Batch payments",
        href: "https://docs.mirageprivacy.com/learn/using-mirage/batch-payments/",
      },
      {
        label: "Proof of delivery",
        href: "https://docs.mirageprivacy.com/learn/privacy/zero-knowledge-proofs/",
      },
      {
        label: "Fees and timing",
        href: "https://docs.mirageprivacy.com/learn/help/fees-and-timing/",
      },
      {
        label: "Privacy and compliance",
        href: "https://docs.mirageprivacy.com/learn/help/privacy-and-compliance/",
      },
      {
        label: "Payment recovery",
        href: "https://docs.mirageprivacy.com/learn/using-mirage/payment-recovery/",
      },
      {
        label: "Open beta announcement",
        href: "https://www.mirageprivacy.com/blog/mirage-open-beta-zk-escrows-and-encrypted-workspaces/",
      },
      {
        label: "Security audit status",
        href: "https://docs.mirageprivacy.com/developers/technical-faq/#has-mirage-been-audited",
      },
      {
        label: "Escrow contracts",
        href: "https://github.com/MiragePrivacy/escrow",
      },
    ],
  },
  {
    ...shieldedTransfer,
    id: "tacit-starfish",
    parentId: "tacit",
    name: "Tacit Starfish",
    provider: "Tacit · Beta",
    status: "Mainnet",
    url: "https://tacit.finance/starfish/",
    logoDomain: "tacit.finance",
    accent: "#79D4FC",
    networks: ["Ethereum"],
    assets: ["ETH", "TAC", "DAI", "wstETH"],
    bestFor:
      "Hold private shares in an asset pool and earn a share of its payment fees.",
    amountModel:
      "A deposit buys shares in one asset pool. Their value changes as fees accrue.",
    depositFee:
      "The block leader collects a quoted fee on top of the deposit. Ethereum gas is separate.",
    withdrawalFee:
      "The pool keeps 0.1% of the withdrawal plus the base fee. The block leader receives a tip.",
    transferFee:
      "The base fee stays in the pool. A separate tip goes to the block leader.",
    waitTime:
      "A block usually takes about 20 minutes. Each step may need a block.",
    transferModel:
      "Send private notes to a Starfish address. Ethereum contracts verify batched spends.",
    privacyModel:
      "Note ownership and amounts are private. Deposits and withdrawals expose addresses and amounts. A block prover can group parts of a payment.",
    cryptography:
      "Locally generated proofs, encrypted notes and STARK verification of batched activity.",
    compliance:
      "The published payment flow describes proof checks without a separate deposit approval step.",
    custody:
      "The user holds the recovery key. Exits depend on the pool contracts and block production.",
    userCaveat:
      "Mainnet beta. If block production stops, the emergency exit process can take weeks.",
    sources: [
      {
        label: "How Starfish works",
        href: "https://tacit.finance/starfish/docs/how-it-works/",
      },
      {
        label: "Fees and recovery",
        href: "https://tacit.finance/starfish/app/tacit-v2.html",
      },
    ],
  },
  {
    ...shieldedTransfer,
    id: "tacit-pay",
    parentId: "tacit",
    name: "Tacit Pay",
    provider: "Tacit",
    status: "Mainnet",
    url: "https://tacit.finance/pay/eth/",
    logoDomain: "tacit.finance",
    accent: "#79D4FC",
    networks: ["Ethereum"],
    assets: ["ETH"],
    bestFor: "Make private ETH payments from a browser using a local key.",
    amountModel:
      "The ETH app can split payments across fixed-size notes and a variable private balance.",
    depositFee: "Funding the pool requires Ethereum gas.",
    withdrawalFee:
      "The selected route determines whether a relay fee applies. Check the amount received.",
    transferFee:
      "The app can relay a payment without the sender paying gas directly. Check the relay quote.",
    waitTime:
      "Allow time for local proof generation, relay submission and Ethereum confirmation.",
    transferModel:
      "Send from a private balance to another Tacit address or withdraw to a public wallet.",
    privacyModel:
      "Private note transfers conceal ownership and value. Public funding and exit amounts can still be correlated.",
    cryptography:
      "Browser-generated Groth16 proofs, note commitments and nullifiers.",
    compliance:
      "The ETH pool verifies proofs. Relay availability depends on the route.",
    custody:
      "The recovery key restores private notes. The pool contracts are immutable.",
    userCaveat:
      "A relay may see your IP address and submission time. Save your recovery key before funding.",
    sources: [
      { label: "ETH app", href: "https://tacit.finance/pay/eth/" },
      {
        label: "Pool and relays",
        href: "https://github.com/z0r0z/tacit/blob/main/docs/EVM-POOL.md",
      },
    ],
  },
  {
    ...shieldedTransfer,
    id: "hinkal",
    name: "Hinkal",
    provider: "Hinkal Wallet",
    status: "Mainnet",
    url: "https://hinkal.io/wallet-info",
    logoDomain: "hinkal.io",
    accent: "#A978F8",
    networks: ["Ethereum"],
    assets: ["ETH", "ERC-20"],
    bestFor:
      "Move between public and confidential accounts, send privately and swap supported tokens.",
    amountModel: "Choose an amount in a supported wallet asset.",
    depositFee: "Hinkal Wallet charges 0.25% to shield funds, plus gas.",
    withdrawalFee:
      "Unshielding or sending privately held funds to a public address costs 0.25% plus gas.",
    transferFee:
      "Private-to-private sends cost 0.25%. Private swaps cost 0.35%. Gas is separate.",
    waitTime: "Incoming deposits undergo address screening before private use.",
    transferModel:
      "Transfer between confidential accounts or send to a public Ethereum address.",
    privacyModel:
      "Confidential transfers conceal balances and payment details from public observers. A public payout reveals the recipient and value.",
    cryptography:
      "Zero-knowledge proofs authorize spends and demonstrate deposit eligibility. Viewing keys allow disclosure.",
    compliance:
      "Hinkal screens deposit addresses with Merkle Science and retains the link to each deposit ID.",
    custody:
      "The comparison covers the self-custodial Hinkal Wallet. Managed integrations have different key controls.",
    userCaveat:
      "A later risk flag can block private use and restrict withdrawal to the original public address.",
    sources: [
      {
        label: "Wallet",
        href: "https://hinkal.io/docs/hinkal-wallet-features",
      },
      {
        label: "Key custody",
        href: "https://hinkal.io/wallet-info",
      },
      {
        label: "Wallet fees",
        href: "https://hinkal.io/docs/hinkal-wallet-fees",
      },
      {
        label: "Screening",
        href: "https://hinkal.io/docs/security-and-compliance-compliance",
      },
    ],
  },
  {
    ...stealthPayment,
    id: "umbra",
    name: "Umbra Cash",
    provider: "ScopeLift",
    status: "Mainnet",
    url: "https://app.umbra.cash/",
    logoDomain: "umbra.cash",
    accent: "#827BF6",
    bestFor:
      "Receive payments through a registered wallet or ENS name without publishing your usual address as the destination.",
    withdrawalFee:
      "Spend ETH with gas or use the available token withdrawal or relayer route.",
    transferModel:
      "The sender derives a one-time address from the recipient’s registered keys. The recipient scans announcements to find payments.",
    privacyModel:
      "The sender knows the intended recipient. Observers see the sender, the one-time destination and the amount.",
    cryptography:
      "Stealth key derivation separates payment discovery from control of the receiving address.",
    compliance:
      "Recipients register keys. The transfer does not require a pool admission decision.",
    custody:
      "The recipient derives the spending key from their own wallet keys and the payment announcement.",
    userCaveat:
      "Withdrawing to a known wallet can identify the recipient. Registration and withdrawal can require gas.",
    sources: [
      {
        label: "Protocol and limitations",
        href: "https://github.com/ScopeLift/umbra-protocol",
      },
      { label: "Setup and receive", href: "https://app.umbra.cash/" },
    ],
  },
  {
    ...stealthPayment,
    id: "fluidkey",
    name: "Fluidkey",
    provider: "Fluidkey",
    status: "Mainnet",
    url: "https://www.fluidkey.com/",
    logoDomain: "fluidkey.com",
    accent: "#47A2F8",
    bestFor:
      "Receive funds through a reusable ENS name and manage one-time smart accounts in a single wallet.",
    withdrawalFee: "Ethereum sends cost the network fee shown in the wallet.",
    transferModel:
      "Each name lookup returns a fresh address. The wallet tracks receipts across the user’s smart accounts.",
    privacyModel:
      "A public observer sees individual payments. Fluidkey has viewing access to discover incoming funds.",
    cryptography:
      "Separate viewing and spending keys control discovery and one-time smart account ownership.",
    compliance:
      "Onchain receipts use ordinary Ethereum transfers. Bank services have separate identity requirements.",
    custody:
      "The user retains spending control. Fluidkey’s viewing access lets it track receipts.",
    userCaveat:
      "Combining several receipts in one payment can publicly link their addresses.",
    sources: [
      {
        label: "Keys and addresses",
        href: "https://docs.fluidkey.com/readme/frequently-asked-questions/",
      },
      {
        label: "Ethereum fees",
        href: "https://docs.fluidkey.com/readme/fee-structure/",
      },
    ],
  },
  {
    ...stealthPayment,
    id: "cloaked",
    name: "Cloaked",
    provider: "Cloaked",
    status: "Mainnet",
    url: "https://app.clkd.xyz/",
    logoDomain: "clkd.xyz",
    accent: "#ACBDF9",
    bestFor:
      "Receive at fresh addresses through one ENS name and pay network costs in the asset being sent.",
    withdrawalFee:
      "Ordinary sends include network costs and an operational buffer. Swaps, bridges and pool deposits have separate fees.",
    transferModel:
      "Resolve the recipient’s name to a fresh account and send a standard Ethereum payment.",
    privacyModel:
      "The sender and amount remain public. The name service handles lookups and the recipient manages the addresses together.",
    cryptography:
      "Stealth addresses separate receipts. The wallet supports delegated execution for gas payments.",
    compliance:
      "The web app has access restrictions. Optional Privacy Pools deposits follow separate screening rules.",
    custody:
      "The wallet is self-custodial. Keep the recovery backup for the chosen login method.",
    userCaveat:
      "Reusing an old address defeats rotation. This comparison covers direct receipts only.",
    sources: [
      { label: "Cloaked wallet", href: "https://www.clkd.xyz/" },
      { label: "Terms and fees", href: "https://clkd.xyz/docs/terms" },
      {
        label: "Wallet specifications",
        href: "https://github.com/ethereum/ethereum-org-website/issues/18211",
      },
    ],
  },
  {
    id: "zama",
    name: "Zama Confidential Tokens",
    provider: "Zama",
    status: "Mainnet",
    privacyType: "Confidential tokens",
    sender: "Public",
    recipient: "Public",
    amount: "Encrypted",
    url: "https://app.zama.org/",
    logoDomain: "zama.org",
    accent: "#FFD208",
    networks: ["Ethereum"],
    assets: ["cUSDC", "cUSDT", "cZAMA", "cAUSD", "cBRON"],
    bestFor:
      "Pay a known address while keeping the token balance and payment amount encrypted.",
    amountModel:
      "Wrap a supported token 1:1 into its confidential counterpart.",
    depositFee:
      "The wrapper issues tokens 1:1. Check the transaction cost in the app.",
    withdrawalFee:
      "Redeem 1:1 after decryption. Check the quoted network cost.",
    transferFee:
      "Encrypted inputs and decryption can incur protocol fees. An app or relayer may cover them. Check the quote for network costs.",
    waitTime:
      "Redemption requires decryption before the underlying tokens can be released.",
    transferModel:
      "Transfer an encrypted amount to a public address using a confidential token contract.",
    privacyModel:
      "Addresses and transaction history remain visible. Authorized parties can decrypt amounts. Wrapping and redemption expose underlying token movements.",
    cryptography:
      "Fully homomorphic encryption lets contracts update encrypted balances. A distributed key service handles authorized decryption.",
    compliance:
      "Access permissions govern disclosure. The underlying token’s issuer restrictions can still apply.",
    custody:
      "Users hold wrapped tokens in their wallets. Redemption depends on the wrapper contract and decryption service.",
    userCaveat:
      "A public wrap followed by a single payment may reveal the likely amount through timing.",
    sources: [
      {
        label: "Wrapper registry",
        href: "https://www.zama.org/confidential-tokens",
      },
      {
        label: "Protocol design",
        href: "https://docs.zama.org/protocol/zama-protocol-litepaper",
      },
      { label: "Zama app", href: "https://app.zama.org/" },
    ],
  },
];

const groupDescriptions: Record<string, string> = {
  "tornado-cash":
    "Classic fixed-denomination mixer contracts plus Nova's Gnosis shielded-balance model.",
  railgun:
    "Private DeFi middleware with 0zk addresses, encrypted balances, and broadcaster-submitted transactions.",
  "privacy-pools":
    "V1 supports private withdrawals. V2 adds private transfers, swaps and yield on Ethereum.",
  "veil-cash":
    "Base-native ETH and USDC privacy pools with verified-user and 0xbow-screened deposit paths.",
  mirage:
    "Private payments on Ethereum. Recipients use their existing wallets without signing up or claiming funds.",
  tacit:
    "Starfish pools earn fees on private payments. Tacit Pay supports shielded ETH payments.",
};

export function getPrivacyGroups(
  filter: PrivacyFilter
): PrivacyProtocolGroup[] {
  const groups = new Map<string, PrivacyProtocolGroup>();
  for (const entry of privacyProtocols) {
    if (filter !== "All" && entry.privacyType !== filter) continue;
    const id = entry.parentId ?? entry.id;
    const group = groups.get(id);
    if (group) group.entries.push(entry);
    else
      groups.set(id, {
        id,
        name: id === "tacit" ? "Tacit" : entry.name,
        description: groupDescriptions[id] ?? entry.bestFor,
        entries: [entry],
      });
  }
  return Array.from(groups.values());
}

export const comparisonFields = [
  "privacyType",
  "sender",
  "recipient",
  "amount",
  "networks",
  "assets",
  "amountModel",
  "depositFee",
  "withdrawalFee",
  "transferFee",
  "waitTime",
  "privacyModel",
  "cryptography",
  "compliance",
] as const;

export const fieldLabels: Record<(typeof comparisonFields)[number], string> = {
  privacyType: "Privacy type",
  sender: "Sender",
  recipient: "Recipient",
  amount: "Transfer amount",
  networks: "Networks",
  assets: "Assets",
  amountModel: "Amount model",
  depositFee: "Deposit fee",
  withdrawalFee: "Withdraw fee",
  transferFee: "In-pool transfer fee",
  waitTime: "Wait / approval",
  privacyModel: "Privacy model",
  cryptography: "Cryptography",
  compliance: "Compliance model",
};

export const allPrivacySources = Array.from(
  new Map(
    privacyProtocols
      .flatMap((protocol) => protocol.sources)
      .map((source) => [source.href, source])
  ).values()
);
