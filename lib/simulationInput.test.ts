import assert from "node:assert/strict";
import test from "node:test";
import { zeroAddress } from "viem";
import { generateTenderlyUrl } from "@/utils";
import { parseSimulationInput } from "./simulationInput";

const to = "0xeb1aadac0a10ac2edfcbe496c3bcbc1dea4f994b";
const data = "0xca253dc9" + "00".repeat(640);
const request = {
  jsonrpc: "2.0",
  id: 10,
  method: "eth_call",
  params: [{ to, data }, "latest"],
};

test("eth_call preserves long calldata and uses the selected network and defaults", () => {
  const tx = parseSimulationInput(JSON.stringify(request, null, 4));
  const url = new URL(generateTenderlyUrl(tx, 8453));
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    contractAddress: to,
    from: zeroAddress,
    network: "8453",
    rawFunctionInput: data,
    value: "0",
  });
});

test("bare RPC objects accept input and preserve wei precision", () => {
  const from = "0x" + "12".repeat(20);
  const value = "1000000000000000001";
  for (const amount of [value, "0xde0b6b3a7640001"]) {
    assert.deepEqual(
      parseSimulationInput(
        JSON.stringify({ from, to, input: data, value: amount })
      ),
      { from, to, data, value }
    );
  }
});

test("viem errors preserve ETH precision and normalize unprefixed data", () => {
  assert.deepEqual(
    parseSimulationInput(`[console] Raw Call Arguments:
    to:   ${to}
    value: 1.000000000000000001 ETH
    data: ca253dc9`),
    { from: zeroAddress, to, data: "0xca253dc9", value: "1000000000000000001" }
  );
});

test("rejects malformed and unsupported requests", () => {
  assert.throws(() => parseSimulationInput("{"), /Invalid JSON/);
  for (const invalid of [
    { ...request, method: "eth_getBalance" },
    { ...request, params: [] },
    { ...request, params: [{ to }, "0x123"] },
    { ...request, params: [{ to }, "latest", {}] },
    { to: "0x123" },
    { to, from: "abc" },
    { to, input: null },
    { to, data: "0xf" },
    { to, data, input: "0x" },
    { to, value: "-1" },
  ])
    assert.throws(() => parseSimulationInput(JSON.stringify(invalid)));
});
