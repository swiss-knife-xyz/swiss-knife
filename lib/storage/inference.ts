import { hexToBytes, type Hex } from "viem";
import type { StorageScope } from "./model";
import { parseStorageLayout } from "./schema";

export type InferredScope = StorageScope & {
  provenance: "inferred";
  truncated: boolean;
};

const kinds = {
  scalar: "Variable",
  map: "Mapping",
  dyn_array: "Array",
  bytes: "Bytes/string",
};

// Represent only the physical bytes. A mapping's key/value types and an
// array's stride cannot be recovered reliably from the base slot.
export function inferredScope(result: {
  variables: {
    slot: string;
    offset: number;
    width: number;
    kind: keyof typeof kinds;
  }[];
  truncated: boolean;
}): InferredScope {
  if (
    !Array.isArray(result.variables) ||
    !result.variables.length ||
    result.variables.length > 4096 ||
    typeof result.truncated !== "boolean"
  )
    throw new Error("No usable fields inferred from bytecode.");
  const types: Record<string, unknown> = {};
  const storage = result.variables.map(({ slot, offset, width, kind }, i) => {
    if (
      !Object.hasOwn(kinds, kind) ||
      typeof slot !== "string" ||
      !/^0x[\da-f]{64}$/i.test(slot) ||
      !Number.isInteger(width) ||
      width < 1 ||
      width > 32 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset + width > 32 ||
      (kind !== "scalar" && width !== 32)
    )
      throw new Error("Invalid inferred field.");
    const type = "bytes" + width;
    types[type] = {
      label: type,
      encoding: "inplace",
      numberOfBytes: String(width),
    };
    const suffix = kind === "dyn_array" ? " (length)" : "";
    const label = `${kinds[kind]} #${i + 1}${suffix}`;
    return { label, slot, offset, type };
  });
  return {
    id: "inferred",
    label: "Inferred from bytecode",
    root: "0",
    provenance: "inferred",
    truncated: result.truncated,
    layout: parseStorageLayout({ storage, types }),
  };
}

export async function inferStorageScope(
  runtime: Hex,
  signal: AbortSignal
): Promise<InferredScope> {
  signal.throwIfAborted();
  if (runtime === "0x" || runtime.length > 2 + 2 * 128 * 1024)
    throw new Error("Unsupported runtime size.");
  const worker = new Worker(new URL("./inference.worker.ts", import.meta.url));
  const failure = new Error("Bytecode inference unavailable.");
  let timer: ReturnType<typeof setTimeout>;
  let abort: () => void;
  try {
    const json = await new Promise<string>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(
        () => reject(new Error("Bytecode inference timed out.")),
        10000
      );
      worker.onerror = worker.onmessageerror = () => reject(failure);
      worker.onmessage = ({ data }) =>
        typeof data === "string" ? resolve(data) : reject(failure);
      worker.postMessage(hexToBytes(runtime));
    });
    return inferredScope(JSON.parse(json));
  } finally {
    clearTimeout(timer!);
    signal.removeEventListener("abort", abort!);
    worker.terminate();
  }
}
