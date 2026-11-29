import { afterEach, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StorageIndexStore } from "@/lib/storage/indexStore";
import { createStorageHistoryHandler } from "@/lib/storage/historyServer";
import { slotHex } from "@/lib/storage/model";
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});
const address = `0x${"11".repeat(20)}`;
function request(extra = "") {
  return new Request(
    `http://localhost:3215/api/storage/history?chainId=1337&address=${address}${extra}`
  );
}
it("uses only the fixed DB path and never accepts an RPC URL or caller-selected file", async () => {
  const handler = createStorageHistoryHandler({ path: () => undefined });
  expect((await handler(request("&rpcUrl=http://localhost:8545"))).status).toBe(
    400
  );
  expect((await handler(request("&db=/tmp/private.sqlite"))).status).toBe(400);
  expect((await handler(request())).status).toBe(503);
});
it("serves a read-only consistent coverage snapshot without source identity or filesystem diagnostics", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ethsh-history-api-"));
  dirs.push(dir);
  const path = join(dir, "index.sqlite");
  const store = new StorageIndexStore(path, {
    version: 1,
    chainId: 1337,
    genesisHash: slotHex(99n),
    sourceId: "a".repeat(64),
    sourceLabel: "Local",
    addresses: [address],
    confirmations: "0",
    details: true,
  });
  const before = store.revision();
  const handler = createStorageHistoryHandler({ path: () => path });
  const response = await handler(request());
  expect(response.status).toBe(200);
  const body = await response.text();
  expect(body).not.toContain(path);
  expect(body).not.toContain("a".repeat(64));
  expect(JSON.parse(body)).toMatchObject({
    chainId: 1337,
    blocks: "0",
    ranges: [],
  });
  expect(store.revision()).toBe(before);
  expect((await handler(request("&kind=changes&slot=0x0"))).status).toBe(400);
  expect(
    (
      await handler(
        new Request(
          `http://localhost/api/storage/history?chainId=1&address=${address}`
        )
      )
    ).status
  ).toBe(404);
  store.close();
});
