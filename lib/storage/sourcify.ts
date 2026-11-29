import { isAddress } from "viem";
import { parseStorageLayout } from "./schema";
import { StorageError, type LayoutArtifact } from "./model";

export function parseSourcifyLayout(
  input: unknown,
  chainId: number,
  address: string
): LayoutArtifact {
  if (!input || typeof input !== "object")
    throw new StorageError(
      "INVALID_LAYOUT",
      "Invalid layout provider response."
    );
  const v = input as Record<string, unknown>;
  if (
    v.chainId !== String(chainId) ||
    typeof v.address !== "string" ||
    v.address.toLowerCase() !== address.toLowerCase() ||
    !["exact_match", "match"].includes(String(v.runtimeMatch)) ||
    !["exact_match", "match"].includes(String(v.match))
  )
    throw new StorageError(
      "INVALID_LAYOUT",
      "Layout provider did not verify this chain/address runtime."
    );
  if (v.storageLayout == null)
    throw new StorageError(
      "UNSUPPORTED",
      "Verified source is available, but its compiler storage layout is unavailable. Use raw slots or import a layout."
    );
  const compilation = v.compilation as Record<string, unknown> | undefined;
  const runtime = v.runtimeBytecode as Record<string, unknown> | undefined;
  const code = runtime?.onchainBytecode;
  if (
    code !== undefined &&
    (typeof code !== "string" ||
      !/^0x(?:[\da-fA-F]{2})+$/.test(code) ||
      code.length > 2 * 1024 * 1024)
  )
    throw new StorageError(
      "INVALID_LAYOUT",
      "Invalid provider runtime bytecode."
    );
  return {
    version: 1,
    chainId,
    address: address.toLowerCase(),
    name: typeof compilation?.name === "string" ? compilation.name : "Contract",
    runtimeMatch: v.runtimeMatch as "exact_match" | "match",
    compiler:
      typeof compilation?.compilerVersion === "string"
        ? compilation.compilerVersion
        : undefined,
    runtimeBytecode: code as LayoutArtifact["runtimeBytecode"],
    scopes: [
      {
        id: "root",
        label: "Root storage",
        root: "0",
        provenance: "sourcify",
        layout: parseStorageLayout(v.storageLayout),
      },
    ],
    warnings: [],
    notes: ["Compiler layout may omit namespaced or assembly storage."],
  };
}
export async function fetchSourcifyLayout(
  chainId: number,
  address: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch
): Promise<LayoutArtifact> {
  if (!Number.isSafeInteger(chainId) || chainId < 1 || !isAddress(address))
    throw new StorageError("INVALID_VALUE", "Invalid contract identity.");
  const response = await fetcher(
    `https://sourcify.dev/server/v2/contract/${chainId}/${address}?fields=storageLayout,compilation,runtimeBytecode.onchainBytecode`,
    {
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      redirect: "error",
      credentials: "omit",
    }
  );
  if (response.status === 404)
    throw new StorageError(
      "UNSUPPORTED",
      "No verified layout found. Use raw slots or import a layout."
    );
  if (!response.ok)
    throw new Error(
      "Storage layout provider is unavailable. Raw slot reading remains available."
    );
  if (!response.body) throw new Error("Empty layout response.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((length += value.length) > 4 * 1024 * 1024)
        throw new StorageError("READ_LIMIT", "Layout response exceeds 4 MiB.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return parseSourcifyLayout(
    JSON.parse(new TextDecoder().decode(bytes)),
    chainId,
    address
  );
}
export function associateRuntime(
  artifact: LayoutArtifact,
  deployedCode: string
): LayoutArtifact {
  if (
    !artifact.runtimeBytecode ||
    artifact.runtimeBytecode.toLowerCase() !== deployedCode.toLowerCase()
  )
    throw new StorageError(
      "INVALID_LAYOUT",
      "Verified layout does not match the code at this snapshot. Use raw slots or supply an explicit manual layout."
    );
  return artifact;
}
