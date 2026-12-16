import assert from "node:assert/strict";
import test from "node:test";
import { convert } from "./conversion";

test("tick zero accounts for token decimals in both directions", () => {
  const { forward, inverse } = convert("tick", "0", 18, 6);
  assert.equal(forward.toString(), "1000000000000");
  assert.equal(inverse.toString(), "1e-12");
});

test("rounds toward the lower tick from either price", () => {
  assert.equal(convert("forward", "1.0001", 18, 18).tick, 1);
  assert.equal(convert("forward", "1.000099999999999999999", 18, 18).tick, 0);
  assert.equal(convert("inverse", "1.00011", 18, 18).tick, -2);
  assert.equal(convert("forward", "2e-12", 6, 18).tick, 6931);
});

test("copied values round trip at both ends and across decimal shifts", () => {
  for (const tick of [-887272, -200000, -1, 0, 1, 200000, 887272]) {
    for (const [a, b] of [
      [18, 18],
      [6, 18],
      [255, 0],
      [0, 255],
    ]) {
      const result = convert("tick", String(tick), a, b);
      for (const direction of ["forward", "inverse"] as const) {
        assert.equal(
          convert(direction, result[direction].toString(), a, b).tick,
          tick
        );
      }
    }
  }
});

test("rejects invalid or out-of-range values", () => {
  for (const tick of ["1.2", "-887273", "887273", "1e2", ""])
    assert.throws(() => convert("tick", tick, 18, 18), RangeError);
  for (const price of ["0", "-1", "Infinity", "1e40", "1e-40", "0x10"])
    assert.throws(() => convert("forward", price, 18, 18), RangeError);
});
