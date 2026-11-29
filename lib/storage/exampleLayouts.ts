import { keccak256, type Hex } from "viem";
import encoded from "./examples/layouts.v1.json";
import { parseStorageLayout } from "./schema";
import type { LayoutArtifact } from "./model";

const examples = encoded.examples.map((entry) => ({
  ...entry,
  artifact: {
    ...entry.artifact,
    scopes: entry.artifact.scopes.map((scope) => ({
      ...scope,
      layout: parseStorageLayout(scope.layout),
    })),
  } as LayoutArtifact,
}));

export const storageExamples = examples.map(({ title, address, artifact }) => ({
  title,
  address,
  chainId: artifact.chainId,
}));

/** Preview only; live code must match before this artifact can drive any reads. */
export function storageExamplePreview(chainId: number, address: string) {
  return examples.find(
    (entry) =>
      entry.artifact.chainId === chainId &&
      entry.address === address.toLowerCase()
  )?.artifact;
}

export function storageExampleLayout(
  chainId: number,
  codeAddress: string,
  runtime: Hex
): LayoutArtifact | undefined {
  const entry = examples.find(
    (item) =>
      item.artifact.chainId === chainId &&
      item.codeAddress === codeAddress.toLowerCase() &&
      item.runtimeHash === keccak256(runtime)
  );
  if (!entry) return;
  return {
    ...entry.artifact,
    runtimeBytecode: runtime,
    scopes: structuredClone(entry.artifact.scopes),
    warnings: [...entry.artifact.warnings],
    notes: entry.artifact.notes ? [...entry.artifact.notes] : undefined,
  };
}

/** A short example transition, cancellable without leaving a late preview behind. */
export function storageExampleTransition(
  signal: AbortSignal,
  publish: () => void
) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve();
    };
    const cancel = () => finish();
    const timer = setTimeout(() => {
      if (!signal.aborted) publish();
      finish();
    }, 450);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
