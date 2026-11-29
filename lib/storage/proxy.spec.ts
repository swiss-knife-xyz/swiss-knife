import { expect, it, vi } from "vitest";
import { getEIP1967StorageSlot } from "@/lib/storageSlots";
import { StorageReadSession, type StorageRpc } from "./reader";
import { hasDelegateCall, resolveStorageCode } from "./proxy";
import { slotHex } from "./model";
import type { Hex } from "viem";
const proxy = "0x1111111111111111111111111111111111111111";
const impl = "0x2222222222222222222222222222222222222222";
const beacon = "0x3333333333333333333333333333333333333333";
const encoded = (a: string) => `0x${"0".repeat(24)}${a.slice(2)}` as Hex;
function rpc(): StorageRpc {
  return {
    chainId: async () => 1,
    block: async (number = 10n) => ({ number, hash: slotHex(number) }),
    code: vi.fn(async (a) => (a === impl ? "0x6000" : "0xf4")),
    word: vi.fn(async () => slotHex(0n)),
    call: vi.fn(async () => encoded(impl)),
  };
}
const create = (transport: StorageRpc, blockNumber = 10n) =>
  StorageReadSession.create({
    rpc: transport,
    chainId: 1,
    address: proxy,
    endpoint: "test",
    signal: new AbortController().signal,
    blockNumber,
  });
it("ignores delegatecall bytes inside PUSH operands", () => {
  expect(hasDelegateCall("0x60f4")).toBe(false);
  expect(hasDelegateCall("0x60f4f4")).toBe(true);
});
it("resolves historical EIP-1967 code without changing storage owner", async () => {
  const transport = rpc();
  vi.mocked(transport.word).mockImplementation(
    async (address, _slot, block) => {
      expect(address).toBe(proxy);
      expect(block.number).toBe(5n);
      return encoded(impl);
    }
  );
  const result = await resolveStorageCode(await create(transport, 5n));
  expect(result).toMatchObject({
    storageAddress: proxy,
    codeAddress: impl,
    hops: [{ kind: "eip1967" }],
  });
});
it("calls a beacon at the selected historical snapshot", async () => {
  const transport = rpc();
  vi.mocked(transport.word).mockImplementation(async (_address, slot) =>
    BigInt(slot) === getEIP1967StorageSlot("beacon")
      ? encoded(beacon)
      : slotHex(0n)
  );
  expect(
    (await resolveStorageCode(await create(transport, 7n))).hops[0].kind
  ).toBe("beacon");
  expect(transport.call).toHaveBeenCalledWith(beacon, "0x5c60da1b", {
    number: 7n,
    hash: slotHex(7n),
  });
});
it("resolves canonical minimal proxies without storage-pointer reads", async () => {
  const transport = rpc();
  vi.mocked(transport.code).mockImplementation(async (a) =>
    a === proxy
      ? `0x363d3d373d3d3d363d73${impl.slice(2)}5af43d82803e903d91602b57fd5bf3`
      : "0x6000"
  );
  expect((await resolveStorageCode(await create(transport))).hops[0].kind).toBe(
    "minimal"
  );
  expect(transport.word).not.toHaveBeenCalled();
});
it("does not silently claim unsupported forwarding is a resolved proxy", async () => {
  const result = await resolveStorageCode(await create(rpc()));
  expect(result.codeAddress).toBe(proxy);
  expect(result.warnings).toHaveLength(1);
});
it("detects forwarding loops and missing implementation code", async () => {
  const transport = rpc();
  vi.mocked(transport.word).mockResolvedValue(encoded(proxy));
  await expect(resolveStorageCode(await create(transport))).rejects.toThrow(
    "loop"
  );
  vi.mocked(transport.word).mockResolvedValue(encoded(impl));
  vi.mocked(transport.code).mockImplementation(async (a) =>
    a === impl ? "0x" : "0xf4"
  );
  await expect(resolveStorageCode(await create(transport))).rejects.toThrow(
    "No contract code"
  );
});

it("resolves a legacy ZeppelinOS pointer at the pinned snapshot", async () => {
  const { LEGACY_IMPLEMENTATION_SLOT, implementationStorageSlot } =
    await import("./proxy");
  const code = `0x7f${slotHex(LEGACY_IMPLEMENTATION_SLOT).slice(2)}54f4` as Hex;
  const transport = rpc();
  vi.mocked(transport.code).mockImplementation(async (a) =>
    a === proxy ? code : "0x6000"
  );
  vi.mocked(transport.word).mockImplementation(async (_a, slot) =>
    BigInt(slot) === LEGACY_IMPLEMENTATION_SLOT ? encoded(impl) : slotHex(0n)
  );
  expect(
    (await resolveStorageCode(await create(transport))).hops[0]
  ).toMatchObject({ kind: "legacy", target: impl });
  // A constant inside a larger PUSH operand must not trigger proxy recognition.
  expect(
    implementationStorageSlot(
      `0x7f${"00".repeat(31)}7f${slotHex(LEGACY_IMPLEMENTATION_SLOT).slice(2)}54`
    )
  ).toBe(getEIP1967StorageSlot("implementation"));
});
