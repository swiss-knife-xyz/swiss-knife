import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createHostedTraceHandler } from "@/lib/tracer/server";
import { slotHex } from "@/lib/storage/model";
const address = `0x${"11".repeat(20)}`;
it("collects diff plus normal prestate through fixed hosts/options and returns no credentials", async () => {
  const options: unknown[] = [];
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    expect(url).toBe("https://eth-mainnet.g.alchemy.com/v2/SECRET");
    const { method, params } = JSON.parse(init!.body as string);
    if (method === "eth_getTransactionByHash")
      return Response.json({ result: null });
    const result =
      method === "eth_chainId"
        ? "0x1"
        : method === "eth_getTransactionReceipt"
          ? {
              transactionHash: slotHex(1n),
              blockHash: slotHex(2n),
              blockNumber: "0x9",
              transactionIndex: "0x0",
              status: "0x1",
            }
          : method === "eth_getBlockByNumber"
            ? {
                hash: slotHex(2n),
                number: "0x9",
                parentHash: slotHex(3n),
                transactions: [slotHex(1n)],
              }
            : (() => {
                options.push(params[1]);
                return params[1].tracerConfig.diffMode
                  ? {
                      pre: {
                        [address]: {
                          code: "0x6000",
                          storage: { "0x0": "0x2" },
                        },
                      },
                      post: { [address]: { storage: { "0x0": "0x4" } } },
                    }
                  : {
                      [address]: { code: "0x6000", storage: { "0x0": "0x2" } },
                    };
              })();
    return Response.json({ result });
  });
  const handler = createHostedTraceHandler({
    kind: "storage-prestate",
    key: () => "SECRET",
    fetch: fetcher,
  });
  const request = (body: unknown) =>
    new Request("https://storage.eth.sh/api/storage/prestate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://storage.eth.sh",
      },
      body: JSON.stringify(body),
    });
  const response = await handler(request({ chainId: 1, hash: slotHex(1n) }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.witness).toMatchObject({
    version: 1,
    source: "geth-prestate",
    chainId: 1,
    blockHash: slotHex(2n),
    accounts: [
      { address, code: "0x6000", storage: { [slotHex(0n)]: slotHex(2n) } },
    ],
  });
  expect(JSON.stringify(body)).not.toContain("SECRET");
  expect(options).toEqual([
    {
      tracer: "prestateTracer",
      timeout: "20s",
      tracerConfig: { diffMode: true },
    },
    {
      tracer: "prestateTracer",
      timeout: "20s",
      tracerConfig: { diffMode: false },
    },
  ]);
  expect(
    (
      await handler(
        request({
          chainId: 1,
          hash: slotHex(1n),
          rpcUrl: "http://localhost:8545",
        })
      )
    ).status
  ).toBe(400);
});
