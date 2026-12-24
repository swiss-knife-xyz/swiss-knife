import { isAddress, parseEther, zeroAddress } from "viem";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRpcCall(text: string) {
  let request: unknown;
  try {
    request = JSON.parse(text);
  } catch {
    throw new Error(
      "Invalid JSON. Paste an eth_call request or its call object."
    );
  }
  if (!isObject(request)) {
    throw new Error("Paste a single eth_call request or call object.");
  }

  let call = request;
  if ("method" in request || "params" in request) {
    if (request.method !== "eth_call") {
      throw new Error("Expected an eth_call request.");
    }
    if (!Array.isArray(request.params) || !isObject(request.params[0])) {
      throw new Error("Expected a call object in params[0].");
    }
    if (
      request.params.length > 2 ||
      (request.params.length === 2 && request.params[1] !== "latest")
    ) {
      throw new Error(
        "Only latest block calls without overrides are supported."
      );
    }
    call = request.params[0];
  }

  const {
    from = zeroAddress,
    to,
    value = "0x0",
    input = "0x",
    data = input,
  } = call;
  if (typeof to !== "string" || !isAddress(to, { strict: false })) {
    throw new Error("Provide a valid RPC to address.");
  }
  if (typeof from !== "string" || !isAddress(from, { strict: false })) {
    throw new Error("Provide a valid RPC from address or omit it.");
  }
  if (typeof data !== "string" || !/^0x(?:[\da-fA-F]{2})*$/.test(data)) {
    throw new Error("RPC data or input must be 0x-prefixed hex bytes.");
  }
  if (
    call.input !== undefined &&
    (typeof input !== "string" || data.toLowerCase() !== input.toLowerCase())
  ) {
    throw new Error("RPC data and input must match.");
  }
  if (typeof value !== "string" || !/^(?:0x[\da-fA-F]+|\d+)$/.test(value)) {
    throw new Error("Use a hex or decimal string in wei for RPC value.");
  }
  return { from, to, data, value: BigInt(value).toString() };
}

export function parseSimulationInput(input: string) {
  const text = input.trim();
  if (text.startsWith("{") || /^\[\s*\{/.test(text)) return parseRpcCall(text);

  const from = text.match(/from:\s+(\w+)/)?.[1] ?? zeroAddress;
  const to = text.match(/to:\s+(\w+)/)?.[1];
  const eth = text.match(/value:\s+([\d.]+)\s+ETH/)?.[1] ?? "0";
  const data = text.match(/data:\s+(?:0x)?([a-fA-F0-9]+)/)?.[1];
  if (!to || !data) {
    throw new Error(
      "Paste a viem error with to and data fields, or an eth_call JSON object."
    );
  }
  return { from, to, data: "0x" + data, value: parseEther(eth).toString() };
}
