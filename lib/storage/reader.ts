import type { Hex } from "viem";
import { StorageError, slotHex, uint256, type ReadWord } from "./model";

export interface StorageRpc {
  chainId(): Promise<number>;
  block(number?: bigint): Promise<{ number: bigint; hash: Hex }>;
  word(
    address: string,
    slot: Hex,
    block: { number: bigint; hash: Hex }
  ): Promise<Hex>;
  code(address: string, block: { number: bigint; hash: Hex }): Promise<Hex>;
  call?(
    address: string,
    data: Hex,
    block: { number: bigint; hash: Hex }
  ): Promise<Hex>;
}
export interface ReadSessionIdentity {
  chainId: number;
  /** Opaque in-memory endpoint generation; never export RPC URLs or credentials. */
  endpoint: string;
  address: string;
  block: { number: bigint; hash: Hex };
}
export interface ReadAction {
  read: ReadWord;
  finish(): Promise<void>;
  readonly requested: number;
}

/** One immutable state snapshot. Share this instance only inside its endpoint generation. */
export class StorageReadSession {
  readonly identity: ReadSessionIdentity;
  private readonly cache = new Map<string, Promise<Hex>>();
  private active = 0;
  private readonly waiting: {
    resolve(): void;
    reject(error: unknown): void;
  }[] = [];
  private invalid = false;
  private constructor(
    identity: ReadSessionIdentity,
    private rpc: StorageRpc,
    private signal: AbortSignal,
    private concurrency: number
  ) {
    this.identity = identity;
    signal.addEventListener(
      "abort",
      () => {
        this.invalidate(
          signal.reason ?? new DOMException("Aborted", "AbortError")
        );
      },
      { once: true }
    );
  }
  static async create(options: {
    rpc: StorageRpc;
    chainId: number;
    endpoint: string;
    address: string;
    blockNumber?: bigint;
    signal: AbortSignal;
    concurrency?: number;
  }) {
    const { rpc, chainId, endpoint, address, signal } = options;
    if (
      !Number.isSafeInteger(chainId) ||
      chainId < 1 ||
      !/^0x[\da-fA-F]{40}$/.test(address)
    )
      throw new StorageError(
        "INVALID_VALUE",
        "Invalid storage session identity."
      );
    const concurrency = options.concurrency ?? 6;
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16)
      throw new StorageError("READ_LIMIT", "Invalid read concurrency.");
    signal.throwIfAborted();
    const actualChainId = await rpc.chainId();
    signal.throwIfAborted();
    if (actualChainId !== chainId)
      throw new StorageError(
        "CHAIN_MISMATCH",
        "RPC returned a different chain ID."
      );
    const block = await rpc.block(options.blockNumber);
    signal.throwIfAborted();
    if (
      typeof block.number !== "bigint" ||
      block.number < 0n ||
      typeof block.hash !== "string" ||
      !/^0x[\da-fA-F]{64}$/.test(block.hash) ||
      (options.blockNumber !== undefined &&
        block.number !== options.blockNumber)
    )
      throw new StorageError(
        "INVALID_VALUE",
        "RPC returned an invalid target block."
      );
    return new StorageReadSession(
      { chainId, endpoint, address: address.toLowerCase(), block },
      rpc,
      signal,
      concurrency
    );
  }
  private check() {
    this.signal.throwIfAborted();
    if (this.invalid)
      throw new StorageError(
        "REORG",
        "Snapshot changed. Inspect again to read a consistent block."
      );
  }
  private invalidate(reason: unknown) {
    this.invalid = true;
    this.cache.clear();
    for (const waiter of this.waiting.splice(0)) waiter.reject(reason);
  }
  private async acquire() {
    this.check();
    if (this.active < this.concurrency) {
      this.active++;
      return;
    }
    await new Promise<void>((resolve, reject) =>
      this.waiting.push({ resolve, reject })
    );
    this.check();
  }
  private release() {
    const waiter = this.waiting.shift();
    if (waiter) waiter.resolve();
    else this.active--;
  }
  async assertCanonical() {
    this.check();
    const now = await this.rpc.block(this.identity.block.number);
    this.check();
    if (now.hash.toLowerCase() !== this.identity.block.hash.toLowerCase()) {
      const error = new StorageError(
        "REORG",
        "The target block was reorganized. Inspect again."
      );
      this.invalidate(error);
      throw error;
    }
  }
  async code(address = this.identity.address) {
    this.check();
    if (!/^0x[\da-fA-F]{40}$/.test(address))
      throw new StorageError("INVALID_VALUE", "Invalid code address.");
    const code = await this.rpc.code(address, this.identity.block);
    this.check();
    if (
      typeof code !== "string" ||
      !/^0x(?:[\da-fA-F]{2})*$/.test(code) ||
      code.length > 2 * 1024 * 1024
    )
      throw new StorageError(
        "INVALID_VALUE",
        "Invalid deployed code response."
      );
    return code;
  }
  async call(address: string, data: Hex) {
    this.check();
    if (!this.rpc.call)
      throw new StorageError(
        "UNSUPPORTED",
        "RPC adapter cannot resolve beacon calls."
      );
    if (
      !/^0x[\da-fA-F]{40}$/.test(address) ||
      !/^0x(?:[\da-fA-F]{2})*$/.test(data)
    )
      throw new StorageError("INVALID_VALUE", "Invalid historical call.");
    const result = await this.rpc.call(address, data, this.identity.block);
    this.check();
    if (
      typeof result !== "string" ||
      !/^0x(?:[\da-fA-F]{2})*$/.test(result) ||
      result.length > 8194
    )
      throw new StorageError(
        "INVALID_VALUE",
        "Invalid historical call response."
      );
    return result;
  }
  action(limit = 256): ReadAction {
    if (!Number.isInteger(limit) || limit < 1 || limit > 4096)
      throw new StorageError("READ_LIMIT", "Read action exceeds 4,096 slots.");
    const requested = new Set<string>();
    let closed = false;
    return {
      get requested() {
        return requested.size;
      },
      read: async (slot) => {
        this.check();
        if (closed)
          throw new StorageError(
            "READ_LIMIT",
            "This read action has finished."
          );
        const key = slotHex(uint256(slot));
        if (!requested.has(key) && requested.size >= limit)
          throw new StorageError(
            "READ_LIMIT",
            `Read limit of ${limit} slots reached. Request a smaller range.`
          );
        requested.add(key);
        let promise = this.cache.get(key);
        if (!promise) {
          promise = (async () => {
            await this.acquire();
            try {
              const word = await this.rpc.word(
                this.identity.address,
                key,
                this.identity.block
              );
              this.check();
              if (typeof word !== "string" || !/^0x[\da-fA-F]{64}$/.test(word))
                throw new StorageError(
                  "INVALID_VALUE",
                  "RPC returned an invalid storage word."
                );
              return word;
            } finally {
              this.release();
            }
          })();
          this.cache.set(key, promise);
          const current = promise;
          void promise.catch(() => {
            if (this.cache.get(key) === current) this.cache.delete(key);
          });
          // Bound memory across many user actions; in-flight promises remain usable.
          if (this.cache.size > 4096)
            this.cache.delete(this.cache.keys().next().value!);
        }
        const word = await promise;
        this.check();
        return word;
      },
      finish: async () => {
        closed = true;
        await this.assertCanonical();
      },
    };
  }
}
