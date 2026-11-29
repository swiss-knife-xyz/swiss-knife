import { expect, it } from "vitest";
import {
  parseStorageShare,
  storageShareUrl,
  parseStorageTransactionShare,
  storageTransactionShareUrl,
  storageInputMode,
} from "./share";
const address = "0x1111111111111111111111111111111111111111";
it("keeps user-entered mapping keys in the fragment and excludes prior endpoint parameters", () => {
  const link = storageShareUrl(
    "https://storage.eth.sh/?rpc=secret&token=credential",
    {
      chainId: 1,
      address,
      block: "123",
      view: "map",
      path: {
        scope: "root",
        declaration: 3,
        steps: [{ kind: "key", key: "private-key-candidate" }],
      },
    }
  );
  const url = new URL(link);
  expect(url.search).not.toContain("private");
  expect(link).not.toContain("secret");
  expect(link).not.toContain("credential");
  expect(parseStorageShare(url)?.path?.steps[0]).toEqual({
    kind: "key",
    key: "private-key-candidate",
  });
});
it("rejects malformed path fragments and unsupported versions", () => {
  for (const input of [
    "{",
    JSON.stringify({ version: 9 }),
    JSON.stringify({
      version: 1,
      scope: "root",
      declaration: 0,
      steps: [{ kind: "member", index: -1 }],
    }),
  ]) {
    expect(() =>
      parseStorageShare(
        new URL(
          `https://storage.eth.sh/?address=${address}#${new URLSearchParams({ path: input })}`
        )
      )
    ).toThrow();
  }
});
it("does not lose large block or array-index precision", () => {
  const block = "900719925474099312345";
  const url = storageShareUrl("https://storage.eth.sh", {
    chainId: 1,
    address,
    block,
    view: "table",
    path: {
      scope: "root",
      declaration: 0,
      steps: [{ kind: "index", index: block }],
    },
  });
  expect(parseStorageShare(new URL(url))?.block).toBe(block);
  expect(parseStorageShare(new URL(url))?.path?.steps[0]).toEqual({
    kind: "index",
    index: block,
  });
});

it("restores contract explorer links and keeps legacy address shares working", () => {
  const url = new URL("https://storage.eth.sh");
  url.searchParams.set("address", `https://basescan.org/address/${address}`);
  expect(parseStorageShare(url)).toMatchObject({ address, chainId: 8453 });
  expect(storageInputMode(url)).toBe("contract");
  expect(
    parseStorageShare(
      new URL(`https://storage.eth.sh?chainId=1&address=${address}`)
    )
  ).toMatchObject({ address, chainId: 1 });
  url.searchParams.set(
    "address",
    `https://basescan.org.evil.test/address/${address}`
  );
  expect(() => parseStorageShare(url)).toThrow();
});
it("restores transaction explorer links, infers their network and does not start a contract lookup", () => {
  const hash = `0x${"12".repeat(32)}`;
  const url = new URL("https://storage.eth.sh");
  url.searchParams.set("tx", `https://basescan.org/tx/${hash}`);
  url.searchParams.set("address", address);
  expect(storageInputMode(url)).toBe("transaction");
  expect(parseStorageShare(url)).toBeUndefined();
  expect(parseStorageTransactionShare(url)).toEqual({ hash, chainId: 8453 });
  expect(
    parseStorageTransactionShare(
      new URL("https://storage.eth.sh?tab=transaction&chainId=8453")
    )
  ).toEqual({ hash: "", chainId: 8453 });
});
it("creates canonical transaction links without contract keys or endpoint data", () => {
  const hash = `0x${"AB".repeat(32)}`;
  const url = new URL(
    storageTransactionShareUrl(
      `https://user:password@storage.eth.sh?address=${address}&rpc=secret#path=private`,
      { chainId: 1, hash }
    )
  );
  expect(url.hash).toBe("");
  expect([...url.searchParams.keys()]).toEqual(["chainId", "tx"]);
  expect(url.toString()).not.toMatch(/private|secret|address=|user|password/);
  expect(parseStorageTransactionShare(url)).toEqual({
    chainId: 1,
    hash: hash.toLowerCase(),
  });
  for (const query of [
    "tab=unknown",
    "tab=transaction&chainId=NaN",
    "tab=transaction&tx=bad",
    "tab=transaction&chainId=9007199254740993",
  ]) {
    expect(() =>
      parseStorageTransactionShare(new URL(`https://storage.eth.sh?${query}`))
    ).toThrow();
  }
});
it("round-trips the Raw Custom subview in a pinned share URL", () => {
  const url = new URL(
    storageShareUrl("https://storage.eth.sh/", {
      chainId: 1,
      address,
      block: "123",
      view: "raw",
      rawTab: "custom",
    })
  );
  expect(url.searchParams.get("rawTab")).toBe("custom");
  expect(parseStorageShare(url)).toMatchObject({
    view: "raw",
    rawTab: "custom",
    block: "123",
  });
});
