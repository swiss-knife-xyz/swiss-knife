import type { Hex } from "viem";

/** Bounded public transaction words, used only as candidates for exact slot matches. */
export function transactionMappingKeys(
  transaction: unknown,
  receipt: Record<string, unknown>
): Hex[] {
  const keys = new Set<Hex>();
  const word = (value: unknown) => {
    if (
      typeof value === "string" &&
      /^0x[\da-f]{64}$/i.test(value) &&
      keys.size < 64
    )
      keys.add(value.toLowerCase() as Hex);
  };
  const address = (value: unknown) => {
    if (typeof value === "string" && /^0x[\da-f]{40}$/i.test(value))
      word(`0x${"0".repeat(24)}${value.slice(2)}`);
  };
  const words = (value: unknown, selector = false) => {
    if (typeof value !== "string" || !/^0x[\da-f]*$/i.test(value)) return;
    const raw = value.slice(selector ? 10 : 2);
    for (let i = 0; i + 64 <= raw.length && i < 4096; i += 64)
      word(`0x${raw.slice(i, i + 64)}`);
  };
  if (transaction && typeof transaction === "object") {
    const tx = transaction as Record<string, unknown>;
    address(tx.from);
    address(tx.to);
    words(tx.input, true);
  }
  if (Array.isArray(receipt.logs))
    for (const value of receipt.logs.slice(0, 128)) {
      if (!value || typeof value !== "object") continue;
      const log = value as Record<string, unknown>;
      if (log.removed === true) continue;
      address(log.address);
      if (Array.isArray(log.topics)) log.topics.slice(1, 4).forEach(word);
      words(log.data);
    }
  return [...keys];
}
