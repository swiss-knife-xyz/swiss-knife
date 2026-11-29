import type { Hex } from "viem";
import type { ImportedSource } from "@/lib/verification/source";
import { verifiedContractBackup } from "@/lib/solidity/verifiedContract";
import { parseStorageLayout } from "./schema";
import { StorageError, type LayoutArtifact } from "./model";

export interface StorageCompilerInput {
  language: "Solidity";
  sources: Record<string, { content: string }>;
  settings: Record<string, unknown>;
}
export interface StorageCompilerOutput {
  errors?: { severity: string; formattedMessage?: string }[];
  contracts?: Record<
    string,
    Record<
      string,
      {
        storageLayout?: unknown;
        evm?: {
          deployedBytecode?: {
            object?: string;
            immutableReferences?: Record<
              string,
              { start: number; length: number }[]
            >;
          };
        };
      }
    >
  >;
  sources?: Record<string, { ast?: unknown }>;
}
export function prepareStorageCompilation(source: ImportedSource) {
  if (source.partial)
    throw new StorageError(
      "UNSUPPORTED",
      "Complete verified sources are required for storage compilation."
    );
  // Shared importer validates source bounds, compiler identity and settings.
  const backup = verifiedContractBackup(source);
  const input = JSON.parse(source.sourceCode) as StorageCompilerInput;
  const split = source.contractName.lastIndexOf(":");
  const sourcePath = source.contractName.slice(0, split);
  const contractName = source.contractName.slice(split + 1);
  if (!input.sources[sourcePath] || !contractName)
    throw new StorageError(
      "INVALID_LAYOUT",
      "Verified entry contract is missing."
    );
  return {
    version: backup.compilerSettings!.version,
    sourcePath,
    contractName,
    input: {
      ...input,
      settings: {
        ...input.settings,
        outputSelection: {
          "*": { "*": ["storageLayout", "evm.deployedBytecode"], "": ["ast"] },
        },
      },
    } as StorageCompilerInput,
  };
}
/** Only compiler-declared immutable spans may vary. Metadata is never blindly stripped. */
export function compiledRuntimeMatches(
  compiled: string,
  actual: Hex,
  references: Record<string, { start: number; length: number }[]> = {}
) {
  if (
    !/^(?:[\da-fA-F]{2})+$/.test(compiled) ||
    !/^0x(?:[\da-fA-F]{2})+$/.test(actual) ||
    compiled.length !== actual.length - 2
  )
    return false;
  const expected = compiled.toLowerCase().split("");
  const deployed = actual.slice(2).toLowerCase().split("");
  const spans = Object.values(references).flat();
  if (spans.length > 4096) return false;
  for (const { start, length } of spans) {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(length) ||
      start < 0 ||
      length < 1 ||
      length > 256 ||
      (start + length) * 2 > expected.length
    )
      return false;
    for (let i = start * 2; i < (start + length) * 2; i++) {
      expected[i] = "0";
      deployed[i] = "0";
    }
  }
  return expected.join("") === deployed.join("");
}
export function artifactFromCompilation(
  source: ImportedSource,
  output: StorageCompilerOutput,
  chainId: number,
  address: string,
  runtime: Hex
): LayoutArtifact {
  const prepared = prepareStorageCompilation(source);
  if (output.errors?.some((e) => e.severity === "error"))
    throw new StorageError(
      "UNSUPPORTED",
      "Exact verified-source compilation failed. Raw slots and manual layouts remain available."
    );
  const contract =
    output.contracts?.[prepared.sourcePath]?.[prepared.contractName];
  if (!contract?.storageLayout)
    throw new StorageError(
      "UNSUPPORTED",
      "This compiler did not produce a storage layout. Use raw slots or a manual layout."
    );
  const code = contract.evm?.deployedBytecode;
  if (
    !code?.object ||
    !compiledRuntimeMatches(code.object, runtime, code.immutableReferences)
  )
    throw new StorageError(
      "INVALID_LAYOUT",
      "Compiled source does not match the deployed code at this snapshot."
    );
  return {
    version: 1,
    chainId,
    address: address.toLowerCase(),
    name: prepared.contractName,
    runtimeMatch: "match",
    compiler: source.compilerVersion,
    runtimeBytecode: runtime,
    scopes: [
      {
        id: "root",
        label: "Root storage",
        root: "0",
        provenance: "compiler",
        layout: parseStorageLayout(contract.storageLayout),
      },
    ],
    warnings: [],
    notes: [
      "Layout generated with the original compiler and matched to deployed code. Namespaced/assembly storage may need additional scopes.",
    ],
  };
}

export async function compileStorageInput(
  version: string,
  input: StorageCompilerInput,
  signal: AbortSignal,
  makeWorker: (url: string) => Worker = (url) => new Worker(url)
): Promise<StorageCompilerOutput> {
  signal.throwIfAborted();
  if (
    !/^soljson-v\d+\.\d+\.\d+\+commit\.[a-f0-9]{8}\.js$/.test(version) ||
    JSON.stringify(input).length > 20 * 1024 * 1024
  )
    throw new StorageError(
      "INVALID_VALUE",
      "Invalid or oversized storage compilation input."
    );
  return new Promise((resolve, reject) => {
    const worker = makeWorker(
      `/worker/solc.worker.js?version=${encodeURIComponent(version)}`
    );
    const cleanup = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      worker.terminate();
    };
    const fail = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const abort = () =>
      fail(signal.reason ?? new DOMException("Aborted", "AbortError"));
    const timeout = setTimeout(
      () =>
        fail(new StorageError("READ_LIMIT", "Storage compilation timed out.")),
      60000
    );
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () =>
      fail(
        new StorageError(
          "UNSUPPORTED",
          "The original compiler could not be loaded."
        )
      );
    worker.onmessage = ({ data }) => {
      if (data.type === "ready") {
        worker.postMessage({ id: 1, input });
        return;
      }
      if (data.type === "load-error" || data.success === false) {
        fail(
          new StorageError(
            "UNSUPPORTED",
            "The original compiler could not generate a layout."
          )
        );
        return;
      }
      if (data.id !== 1 || !data.success || !data.output) return;
      if (JSON.stringify(data.output).length > 32 * 1024 * 1024) {
        fail(new StorageError("READ_LIMIT", "Compiler output exceeds 32 MiB."));
        return;
      }
      cleanup();
      resolve(data.output);
    };
  });
}
