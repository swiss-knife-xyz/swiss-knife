import type { Hex } from "viem";
import { getEIP1967StorageSlot } from "@/lib/storageSlots";
import { StorageError } from "./model";
import type { StorageReadSession } from "./reader";

export interface CodeResolution {
  storageAddress: string;
  codeAddress: string;
  code: Hex;
  /** Original storage owner runtime, independently of delegated code. */
  ownerCode?: Hex;
  hops: {
    address: string;
    kind: "eip1967" | "beacon" | "minimal";
    target: string;
  }[];
  warnings: string[];
}
export function wordAddress(word: string): string | undefined {
  if (!/^0x0{24}[\da-fA-F]{40}$/.test(word) || BigInt(word) === 0n) return;
  return `0x${word.slice(-40)}`.toLowerCase();
}
export function hasDelegateCall(code: Hex) {
  const bytes = code.slice(2);
  for (let pc = 0; pc < bytes.length; pc += 2) {
    const op = parseInt(bytes.slice(pc, pc + 2), 16);
    if (op === 0xf4 || op === 0xf2) return true;
    if (op >= 0x60 && op <= 0x7f) pc += 2 * (op - 0x5f);
  }
  return false;
}
/** Resolve code at this state, while all delegated storage remains owned by the original address. */
export async function resolveStorageCode(
  session: StorageReadSession
): Promise<CodeResolution> {
  const result: CodeResolution = {
    storageAddress: session.identity.address,
    codeAddress: session.identity.address,
    code: "0x",
    hops: [],
    warnings: [],
  };
  const visited = new Set<string>();
  const action = session.action(4);
  try {
    for (let depth = 0; depth < 8; depth++) {
      if (visited.has(result.codeAddress))
        throw new StorageError(
          "UNSUPPORTED",
          "Proxy forwarding loop detected."
        );
      visited.add(result.codeAddress);
      result.code = await session.code(result.codeAddress);
      if (depth === 0) result.ownerCode = result.code;
      if (result.code === "0x")
        throw new StorageError(
          "UNSUPPORTED",
          "No contract code exists at the selected snapshot."
        );
      if (/^0xef0100[\da-f]{40}$/i.test(result.code)) {
        result.warnings.push(
          "EIP-7702 delegation needs an explicit code-context adapter. Inspect raw storage or supply a manual layout."
        );
        await action.finish();
        return result;
      }
      // Canonical EIP-1167 runtime. Unrecognized variants remain explicit partial coverage.
      const minimal =
        /^0x363d3d373d3d3d363d73([\da-f]{40})5af43d82803e903d91602b57fd5bf3$/i.exec(
          result.code
        );
      let target: string | undefined;
      let kind: "minimal" | "eip1967" | "beacon" = "minimal";
      if (minimal) target = `0x${minimal[1]}`.toLowerCase();
      else if (hasDelegateCall(result.code)) {
        // An implementation can itself delegate to a library. Do not repeatedly
        // apply its owner's proxy pointer unless this code references a standard
        // pointer slot; doing so would turn ordinary library use into a false loop.
        if (
          depth > 0 &&
          !["implementation", "beacon"].some((key) =>
            result.code
              .toLowerCase()
              .includes(
                getEIP1967StorageSlot(key).toString(16).padStart(64, "0")
              )
          )
        ) {
          result.warnings.push(
            "Implementation may delegate to additional code scopes; the standard proxy target is retained."
          );
          await action.finish();
          return result;
        }
        target = wordAddress(
          await action.read(getEIP1967StorageSlot("implementation"))
        );
        kind = "eip1967";
        if (!target) {
          const beacon = wordAddress(
            await action.read(getEIP1967StorageSlot("beacon"))
          );
          if (beacon) {
            target = wordAddress(await session.call(beacon, "0x5c60da1b"));
            if (!target)
              throw new StorageError(
                "UNSUPPORTED",
                "Beacon returned an invalid implementation address."
              );
            kind = "beacon";
          }
        }
        if (!target)
          result.warnings.push(
            "Delegate execution detected without a supported proxy pointer. This code may use additional storage scopes."
          );
      }
      if (!target) {
        await action.finish();
        return result;
      }
      result.hops.push({ address: result.codeAddress, kind, target });
      result.codeAddress = target;
    }
    throw new StorageError(
      "UNSUPPORTED",
      "Proxy forwarding exceeds eight code scopes."
    );
  } catch (error) {
    throw error;
  }
}
