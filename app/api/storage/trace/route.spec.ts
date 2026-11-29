import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createHostedTraceHandler } from "@/lib/tracer/server";
const hash = `0x${"11".repeat(32)}`;
const blockHash = `0x${"22".repeat(32)}`;
const address = `0x${"33".repeat(20)}`;
function request(body: unknown = { chainId: 1, hash }) {
  return new Request("https://storage.eth.sh/api/storage/trace", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://storage.eth.sh",
    },
    body: JSON.stringify(body),
  });
}
describe("fixed hosted storage trace transport", () => {
  it("only issues fixed diff and identity methods, returning allowlisted public evidence", async () => {
    const calls: { method: string; params: unknown[] }[] = [];
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe("https://eth-mainnet.g.alchemy.com/v2/SECRET");
      expect(init).toMatchObject({
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
      });
      const rpc = JSON.parse(init!.body as string);
      calls.push(rpc);
      const result =
        rpc.method === "eth_chainId"
          ? "0x1"
          : rpc.method === "eth_getTransactionReceipt"
            ? {
                transactionHash: hash,
                blockHash,
                blockNumber: "0x9",
                transactionIndex: "0x0",
                status: "0x1",
              }
            : rpc.method === "eth_getBlockByNumber"
              ? {
                  hash: blockHash,
                  parentHash: hash,
                  number: "0x9",
                  transactions: [hash],
                }
              : { pre: {}, post: { [address]: { storage: { "0x0": "0x1" } } } };
      return Response.json({ result });
    });
    const handler = createHostedTraceHandler({
      kind: "storage",
      fetch: fetcher,
      key: () => "SECRET",
    });
    const response = await handler(request());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      source: "geth-prestate-diff",
      chainId: 1,
      transactionHash: hash,
      changes: [{ address }],
    });
    expect(JSON.stringify(body)).not.toContain("SECRET");
    expect(
      calls.find((c) => c.method === "debug_traceTransaction")?.params
    ).toEqual([
      hash,
      {
        tracer: "prestateTracer",
        timeout: "20s",
        tracerConfig: { diffMode: true },
      },
    ]);
    expect(calls.map((c) => c.method)).toEqual([
      "eth_chainId",
      "eth_getTransactionReceipt",
      "eth_getBlockByNumber",
      "debug_traceTransaction",
      "eth_getTransactionByHash",
      "eth_getBlockByNumber",
      "eth_getTransactionReceipt",
    ]);
  });
  it("does not infer diff capability from the wider callTracer list and rejects a caller URL", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const handler = createHostedTraceHandler({
      kind: "storage",
      fetch: fetcher,
      key: () => "SECRET",
    });
    expect((await handler(request({ chainId: 324, hash }))).status).toBe(404);
    expect(
      (
        await handler(
          request({ chainId: 1, hash, rpcUrl: "http://localhost:8545" })
        )
      ).status
    ).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it.each(["storage", "storage-prestate"] as const)(
  "%s reads the server environment key and never echoes provider diagnostics",
  async (kind) => {
    vi.stubEnv("ALCHEMY_API_KEY", "SERVER_SECRET");
    try {
      const fetcher = vi.fn<typeof fetch>().mockRejectedValue(
        new Error("https://base-mainnet.g.alchemy.com/v2/SERVER_SECRET")
      );
      const handler = createHostedTraceHandler({ kind, fetch: fetcher });
      const response = await handler(request({ chainId: 8453, hash }));
      expect(response.status).toBe(502);
      expect(await response.text()).toBe(
        JSON.stringify({ error: "Tracing provider is unavailable." })
      );
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher.mock.calls[0][0]).toBe(
        "https://base-mainnet.g.alchemy.com/v2/SERVER_SECRET"
      );
    } finally {
      vi.unstubAllEnvs();
    }
  }
);
