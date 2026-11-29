import { expect, it, vi } from "vitest";
import solc from "solc";
import {
  artifactFromCompilation,
  compileStorageInput,
  compiledRuntimeMatches,
  prepareStorageCompilation,
} from "./compiler";
import type { ImportedSource } from "@/lib/verification/source";
const source: ImportedSource = {
  contractName: "Fixture.sol:Fixture",
  compilerVersion: "0.8.28+commit.7893614a",
  constructorArguments: "",
  licenseType: "MIT",
  files: ["Fixture.sol"],
  partial: false,
  sourceCode: JSON.stringify({
    language: "Solidity",
    sources: {
      "Fixture.sol": {
        content:
          "pragma solidity 0.8.28; contract Fixture { uint public x; address public immutable owner; constructor() { owner = msg.sender; } }",
      },
    },
    settings: {
      optimizer: { enabled: true, runs: 432 },
      metadata: { bytecodeHash: "none" },
    },
  }),
};
it("preserves exact source/settings and requests layout output without modifying the global compiler flow", () => {
  const prepared = prepareStorageCompilation(source);
  expect(prepared.version).toBe("soljson-v0.8.28+commit.7893614a.js");
  expect(prepared.input.settings.optimizer).toEqual({
    enabled: true,
    runs: 432,
  });
  expect(prepared.input.settings.metadata).toEqual({ bytecodeHash: "none" });
  const output = JSON.parse(solc.compile(JSON.stringify(prepared.input)));
  const bytecode = output.contracts["Fixture.sol"].Fixture.evm.deployedBytecode;
  const artifact = artifactFromCompilation(
    source,
    output,
    1,
    "0x1111111111111111111111111111111111111111",
    `0x${bytecode.object}`
  );
  expect(artifact.scopes[0].layout.storage.map((d) => d.label)).toEqual(["x"]);
  expect(artifact.scopes[0].provenance).toBe("compiler");
  expect(() =>
    artifactFromCompilation(source, output, 1, artifact.address, "0x6000")
  ).toThrow("does not match");
});
it("permits only compiler-declared immutable spans to differ", () => {
  expect(
    compiledRuntimeMatches("60000000", "0x60112200", {
      "1": [{ start: 1, length: 2 }],
    })
  ).toBe(true);
  expect(
    compiledRuntimeMatches("60000000", "0x61112200", {
      "1": [{ start: 1, length: 2 }],
    })
  ).toBe(false);
  expect(
    compiledRuntimeMatches("60000000", "0x60000000", {
      "1": [{ start: 3, length: 2 }],
    })
  ).toBe(false);
});
it("rejects partial sources and unavailable old-compiler artifacts without fabricating an empty layout", () => {
  expect(() => prepareStorageCompilation({ ...source, partial: true })).toThrow(
    "Complete"
  );
  expect(() =>
    artifactFromCompilation(
      source,
      { contracts: { "Fixture.sol": { Fixture: {} } } },
      1,
      "0x1111111111111111111111111111111111111111",
      "0x6000"
    )
  ).toThrow("did not produce");
});

it("terminates a worker when its read session is cancelled and ignores late output", async () => {
  const controller = new AbortController();
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: undefined as unknown,
    onerror: undefined as unknown,
  };
  const { input, version } = prepareStorageCompilation(source);
  const result = compileStorageInput(
    version,
    input,
    controller.signal,
    () => worker as unknown as Worker
  );
  (worker.onmessage as (event: unknown) => void)({ data: { type: "ready" } });
  expect(worker.postMessage).toHaveBeenCalledTimes(1);
  const rejection = expect(result).rejects.toMatchObject({
    name: "AbortError",
  });
  controller.abort();
  (worker.onmessage as (event: unknown) => void)({
    data: { id: 1, success: true, output: { contracts: {} } },
  });
  await rejection;
  expect(worker.terminate).toHaveBeenCalled();
});
it("bounds an unresponsive compiler worker and terminates it on timeout", async () => {
  vi.useFakeTimers();
  try {
    const worker = { postMessage: vi.fn(), terminate: vi.fn() };
    const { input, version } = prepareStorageCompilation(source);
    const result = compileStorageInput(
      version,
      input,
      new AbortController().signal,
      () => worker as unknown as Worker
    );
    const rejection = expect(result).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(60000);
    await rejection;
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
