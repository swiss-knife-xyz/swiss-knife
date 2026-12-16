import Decimal from "decimal.js";
import { MIN_TICK, MAX_TICK } from "../lib/constants";

const Price = Decimal.clone({ precision: 40 });
const base = new Price("1.0001");
export type Field = "tick" | "forward" | "inverse";

export function convert(
  field: Field,
  input: string,
  decimals0: number,
  decimals1: number
) {
  const value = input.trim();
  const shift = decimals0 - decimals1;
  const quote = (tick: number, inverse = false) =>
    base
      .pow(inverse ? -tick : tick)
      .times(new Price(10).pow(inverse ? -shift : shift));

  if (field === "tick") {
    const tick = Number(value);
    if (!/^[+-]?\d+$/.test(value) || tick < MIN_TICK || tick > MAX_TICK) {
      throw new RangeError(
        `Enter a whole tick from ${MIN_TICK} to ${MAX_TICK}.`
      );
    }
    return { tick, forward: quote(tick), inverse: quote(tick, true) };
  }

  if (
    !/^[+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ||
    !new Price(value).gt(0)
  ) {
    throw new RangeError("Enter a positive price.");
  }
  const price = new Price(value);
  const inverse = field === "inverse";
  // Compare in the entered direction so a copied boundary survives a round trip.
  const compare = (tick: number) =>
    price.cmp(quote(tick, inverse)) * (inverse ? -1 : 1);
  if (compare(MIN_TICK) < 0 || compare(MAX_TICK) > 0) {
    throw new RangeError("Price is outside the tick range for these decimals.");
  }
  let low = MIN_TICK;
  let high = MAX_TICK;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (compare(mid) >= 0) low = mid;
    else high = mid - 1;
  }
  const reciprocal = new Price(1).div(price);
  return {
    tick: low,
    forward: inverse ? reciprocal : price,
    inverse: inverse ? price : reciprocal,
  };
}
