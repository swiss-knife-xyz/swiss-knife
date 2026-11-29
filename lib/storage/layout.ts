import { keccak256, type Hex } from "viem";
import { associateRuntime } from "./sourcify";
import { StorageError, type LayoutArtifact } from "./model";
import type { VerifiedContract } from "@/lib/solidity/verifiedContract";

import { readLayoutCache, writeLayoutCache } from "./layoutCache";

const pending = new Map<string, Promise<LayoutArtifact>>();
const cache = new Map<string, LayoutArtifact>();
/** Cache only code-associated layouts. Snapshot values remain session-local. */
type LayoutOptions = {
  chainId: number;
  address: string;
  runtime: Hex;
  signal: AbortSignal;
  onStatus?(text: string): void;
  fetcher?: typeof fetch;
};

/** Deduplicate metadata reads without letting a collapsed slot cancel another reader. */
export async function resolveStorageLayout(
  options: LayoutOptions
): Promise<LayoutArtifact> {
  options.signal.throwIfAborted();
  const key = `${options.chainId}:${options.address.toLowerCase()}:${keccak256(options.runtime)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let task = pending.get(key);
  if (!task) {
    task = loadStorageLayout({
      ...options,
      signal: AbortSignal.timeout(60000),
    });
    pending.set(key, task);
    void task
      .finally(() => {
        if (pending.get(key) === task) pending.delete(key);
      })
      .catch(() => {});
  }
  return new Promise((resolve, reject) => {
    const abort = () => {
      cleanup();
      reject(options.signal.reason);
    };
    const cleanup = () => options.signal.removeEventListener("abort", abort);
    options.signal.addEventListener("abort", abort, { once: true });
    task.then(
      (value) => {
        cleanup();
        if (!options.signal.aborted) resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      }
    );
    if (options.signal.aborted) abort();
  });
}
async function loadStorageLayout(
  options: LayoutOptions
): Promise<LayoutArtifact> {
  const { chainId, address, runtime, signal } = options;
  signal.throwIfAborted();
  const fetcher = options.fetcher ?? fetch;
  const key = `${chainId}:${address.toLowerCase()}:${keccak256(runtime)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const stored = await readLayoutCache(key, chainId, address, runtime);
  signal.throwIfAborted();
  if (stored) {
    cache.set(key, stored);
    return stored;
  }
  const { storageExampleLayout } = await import("./exampleLayouts");
  signal.throwIfAborted();
  const example = storageExampleLayout(chainId, address, runtime);
  if (example) {
    remember(key, example);
    return example;
  }
  const query = new URLSearchParams({ chainId: String(chainId), address });
  let providerFailure: unknown;
  try {
    const response = await fetcher(`/api/storage/layout?${query}`, { signal });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "Layout unavailable.");
    const artifact = associateRuntime(body as LayoutArtifact, runtime);
    remember(key, artifact);
    return artifact;
  } catch (error) {
    signal.throwIfAborted();
    providerFailure = error;
  }
  options.onStatus?.("Loading original verified sources…");
  const {
    artifactFromCompilation,
    compileStorageInput,
    prepareStorageCompilation,
  } = await import("./compiler");
  const response = await fetcher(`/api/solidity/import-contract?${query}`, {
    signal,
  });
  const body = await response.json();
  if (!response.ok)
    throw providerFailure instanceof Error
      ? providerFailure
      : new StorageError("UNSUPPORTED", "No verified storage layout found.");
  const source = body as VerifiedContract;
  if (
    source.chainId !== chainId ||
    source.address.toLowerCase() !== address.toLowerCase()
  )
    throw new StorageError(
      "INVALID_LAYOUT",
      "Verified-source identity mismatch."
    );
  const prepared = prepareStorageCompilation(source.source);
  options.onStatus?.(
    `Generating layout with solc ${source.source.compilerVersion}…`
  );
  const output = await compileStorageInput(
    prepared.version,
    prepared.input,
    signal
  );
  signal.throwIfAborted();
  const artifact = artifactFromCompilation(
    source.source,
    output,
    chainId,
    address,
    runtime
  );
  remember(key, artifact);
  return artifact;
}
function remember(key: string, artifact: LayoutArtifact) {
  cache.set(key, artifact);
  void writeLayoutCache(key, artifact);
  if (cache.size > 32) cache.delete(cache.keys().next().value!);
}

export async function discoverStorageNamespaces(
  artifact: LayoutArtifact,
  signal: AbortSignal,
  onStatus?: (text: string) => void
): Promise<LayoutArtifact> {
  signal.throwIfAborted();
  if (!artifact.runtimeBytecode)
    throw new StorageError(
      "INVALID_LAYOUT",
      "Namespace discovery requires a code-associated verified artifact."
    );
  const {
    artifactFromCompilation,
    compileStorageInput,
    prepareStorageCompilation,
  } = await import("./compiler");
  const {
    namespaceDeclarations,
    namespaceCompilerInput,
    namespaceScopes,
    enrichUnderlyingTypes,
  } = await import("./namespaces");
  onStatus?.("Loading verified namespace declarations…");
  const response = await fetch(
    `/api/solidity/import-contract?${new URLSearchParams({ chainId: String(artifact.chainId), address: artifact.address })}`,
    { signal }
  );
  const body = await response.json();
  if (!response.ok)
    throw new StorageError(
      "UNSUPPORTED",
      "Verified sources are unavailable for namespace discovery."
    );
  const verified = body as VerifiedContract;
  if (
    verified.chainId !== artifact.chainId ||
    verified.address.toLowerCase() !== artifact.address
  )
    throw new StorageError(
      "INVALID_LAYOUT",
      "Namespace source identity mismatch."
    );
  const prepared = prepareStorageCompilation(verified.source);
  const original = await compileStorageInput(
    prepared.version,
    prepared.input,
    signal
  );
  const compiled = artifactFromCompilation(
    verified.source,
    original,
    artifact.chainId,
    artifact.address,
    artifact.runtimeBytecode
  );
  compiled.scopes[0].layout = enrichUnderlyingTypes(
    compiled.scopes[0].layout,
    original
  );
  const declarations = namespaceDeclarations(original);
  if (declarations.length) {
    onStatus?.(
      `Extracting ${declarations.length} annotated namespace${declarations.length === 1 ? "" : "s"}…`
    );
    const transformed = await compileStorageInput(
      prepared.version,
      namespaceCompilerInput(prepared.input, declarations),
      signal
    );
    const scopes = namespaceScopes(declarations, transformed).map((scope) => ({
      ...scope,
      layout: enrichUnderlyingTypes(scope.layout, transformed),
    }));
    compiled.scopes.push(...scopes);
    compiled.notes = [
      "Namespace roots come from verified ERC-7201 annotations. Arbitrary assembly storage may require manual scopes.",
    ];
  } else
    compiled.notes = [
      "No standard ERC-7201 annotations found. Assembly storage can still be inspected with a manual scope.",
    ];
  signal.throwIfAborted();
  remember(
    `${artifact.chainId}:${artifact.address}:${keccak256(artifact.runtimeBytecode)}`,
    compiled
  );
  return compiled;
}
