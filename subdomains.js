const subdomains = {
  IPFS: {
    base: "ipfs",
    paths: [],
  },
  CALLDATA: {
    base: "calldata",
    paths: ["decoder", "encoder", "viem-error-simulate", "cowswap"],
  },
  TRACE: {
    base: "trace",
    paths: [],
  },
  CONTRACT: {
    base: "explorer",
    paths: ["verify"],
  },
  EXPLORER: {
    base: "explorers",
    paths: [],
    isRelativePath: true,
  },
  CONVERTER: {
    base: "converter",
    paths: ["eth", "gas-cost", "hexadecimal", "keccak256", "padding", "address-checksum"],
  },
  CONSTANTS: {
    base: "constants",
    paths: [],
  },
  EPOCH_CONVERTER: {
    base: "epoch-converter",
    paths: [],
  },
  TRANSACT: {
    base: "tx",
    paths: [],
  },
  STORAGE_SLOTS: {
    base: "storage-slots",
    paths: [],
  },
  STORAGE: {
    base: "storage",
    paths: [],
  },
  CHARACTER_COUNTER: {
    base: "character-counter",
    paths: [],
  },
  UNISWAP: {
    base: "uniswap",
    paths: ["tick-to-price", "pool-price-to-target", "initialize-pool", "add-liquidity", "swap", "positions"],
  },
  DETERMINE_ADDRESS: {
    base: "determine-address",
    paths: [],
    isRelativePath: true,
  },
  CONTRACT_DIFF: {
    base: "contract-diff",
    paths: [],
  },
  FOUNDRY: {
    base: "foundry",
    paths: ["forge-stack-tracer-ui"],
  },
  WALLET: {
    base: "wallet",
    paths: ["bridge", "ds-proxy", "coinbase-smart-wallet", "signatures"],
  },
  MIGRATE: {
    base: "migrate",
    paths: [],
  },
  GWEI: {
    base: "gwei",
    paths: [],
  },
  ENS: {
    base: "ens",
    paths: ["history", "ccip"],
  },
  "7702BEAT": {
    base: "7702beat",
    paths: [],
  },
  SAFE: {
    base: "safe",
    paths: ["calldata-decoder", "eip-712-hash"],
  },
  APPS: {
    base: "apps",
    paths: [],
  },
  SOLIDITY: {
    base: "solidity",
    paths: ["compiler"],
  },
  USDC_PAY: {
    base: "usdc-pay",
    paths: [],
  },
  SIWE: {
    base: "siwe",
    paths: [],
  },
  FAUCET: {
    base: "faucet",
    paths: [],
  },
  SKILLS: {
    base: "skills",
    paths: [],
  },
  ORGS: {
    base: "orgs",
    paths: [],
    isRelativePath: true,
  },
  RIP: {
    base: "rip",
    paths: [],
  },
  PRIVACY: {
    base: "privacy",
    paths: [],
  },
};

module.exports = subdomains;
