import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { fetchPortfolio } from "../../migrate/lib/portfolioApi";
import { GET } from "./route";

test("Migrate bypasses both caches on first load and reload while shared callers keep normal caching", async (t) => {
  const address = "0x1111111111111111111111111111111111111111";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL, init: RequestInit) => {
    const url = new URL(input, "https://migrate.eth.sh");
    const fresh = url.searchParams.get("refresh") === "1";
    if (url.hostname === "walletchan.eth.sh") {
      calls.push(url.href);
      assert.equal(init.cache, "no-store");
      return Response.json({ tokens: [{ symbol: "USDC" }] });
    }
    assert.equal(init.cache, fresh ? "no-store" : "default");
    const response = await GET(new NextRequest(url));
    assert.equal(response.headers.get("cache-control"), fresh ? "no-store" : "public, max-age=30");
    return response;
  });

  for (const fresh of [true, true, false]) {
    const data = await fetchPortfolio(address, undefined, fresh);
    assert.equal(data.tokens[0].symbol, "USDC");
  }
  const url = `https://walletchan.eth.sh/api/portfolio?address=${address}`;
  assert.deepEqual(calls, [url + "&refresh=1", url + "&refresh=1", url]);
});
