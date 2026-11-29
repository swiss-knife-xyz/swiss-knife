import { expect, it } from "vitest";
import { exportStorageSnapshot, importStorageSnapshot } from "./export";
import { slotHex } from "./model";
it("exports exact public snapshot evidence without endpoint credentials or diagnostics", () => {
  const exported = exportStorageSnapshot(
    {
      chainId: 1,
      address: "0x1111111111111111111111111111111111111111",
      endpoint: "https://rpc.example/private?key=secret",
      block: { number: 9007199254740993123n, hash: slotHex(1n) },
    },
    undefined,
    [
      {
        location: {
          slot: 9007199254740993123n,
          offset: 0,
          label: "value",
          type: "uint256",
          path: [],
        },
        value: {
          kind: "scalar",
          type: "uint256",
          value: "9007199254740993123",
          raw: slotHex(123n),
        },
      },
      {
        location: {
          slot: 0n,
          offset: 0,
          label: "unknown",
          type: "uint256",
          path: [],
        },
        error: "RPC https://rpc.example?key=secret",
      },
    ]
  );
  expect(exported).not.toContain("secret");
  expect(exported).not.toContain("endpoint");
  const parsed = JSON.parse(exported);
  expect(parsed.block.number).toBe("9007199254740993123");
  expect(parsed.entries[0].location.slot).toBe("9007199254740993123");
  expect(parsed.entries[1]).toMatchObject({ unavailable: true });
});

it("round-trips precise offline data and rejects forged structure without treating source labels as verification", () => {
  const exported = exportStorageSnapshot(
    {
      chainId: 1,
      address: "0x1111111111111111111111111111111111111111",
      endpoint: "private",
      block: { number: 9007199254740993123n, hash: slotHex(9n) },
    },
    undefined,
    [
      {
        location: {
          slot: 9007199254740993123n,
          offset: 31,
          type: "bytes32",
          label: "raw",
          path: [],
        },
        value: {
          kind: "scalar",
          type: "bytes32",
          value: slotHex(2n),
          raw: slotHex(2n),
        },
      },
    ],
    {
      address: "0x1111111111111111111111111111111111111111",
      runtimeHash: slotHex(3n),
      match: "manual",
    }
  );
  const parsed = importStorageSnapshot(exported);
  expect(parsed.entries[0].location.slot).toBe(9007199254740993123n);
  expect(parsed.block.number).toBe("9007199254740993123");
  expect(parsed.code?.match).toBe("manual");
  const base = JSON.parse(exported);
  expect(() =>
    importStorageSnapshot(JSON.stringify({ ...base, version: 2 }))
  ).toThrow("Invalid storage snapshot");
  expect(() =>
    importStorageSnapshot(
      JSON.stringify({ ...base, block: { ...base.block, hash: "0x00" } })
    )
  ).toThrow("Invalid storage snapshot");
  expect(() =>
    importStorageSnapshot(
      JSON.stringify({ ...base, entries: Array(4097).fill(base.entries[0]) })
    )
  ).toThrow("Invalid storage snapshot");
  base.entries[0].location.declaration = 0;
  expect(() => importStorageSnapshot(JSON.stringify(base))).toThrow(
    "Invalid storage snapshot"
  );
  expect(() => importStorageSnapshot("x".repeat(8 * 1024 * 1024 + 1))).toThrow(
    "8 MiB"
  );
});
