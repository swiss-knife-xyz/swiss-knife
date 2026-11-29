import { createRequire } from "node:module";
import { writeFile, mkdir } from "node:fs/promises";
import { getEIP1967StorageSlot } from "@/lib/storageSlots";
import { associateRuntime } from "@/lib/storage/sourcify";
import { keccak256, type Address, type Hex } from "viem";
const require = createRequire(import.meta.url);
createRequire(require.resolve("next/package.json"))("@next/env").loadEnvConfig(
  process.cwd(),
  true
);
async function main() {
  const examples = [
    { title: "UNI", address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984" },
    {
      title: "Aave V3 Pool",
      address: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
    },
    {
      title: "Uniswap V4 PoolManager",
      address: "0x000000000004444c5dc75cB358380D2e3dE08A90",
    },
  ];
  const { getPublicClient } = await import("@/lib/publicClient");
  const { fetchSourcifyLayout } = await import("@/lib/storage/sourcify");
  const client = getPublicClient(1);
  const results = [];
  for (const example of examples) {
    const address = example.address.toLowerCase() as Address;
    let codeAddress = address;
    if (example.title === "Aave V3 Pool") {
      const pointer = await client.getStorageAt({
        address,
        slot: `0x${getEIP1967StorageSlot("implementation").toString(16).padStart(64, "0")}`,
      });
      if (!pointer) throw new Error("Missing proxy implementation");
      codeAddress = `0x${pointer.slice(-40)}` as Address;
    }
    const runtime = await client.getBytecode({ address: codeAddress });
    if (!runtime) throw new Error("Missing runtime");
    const artifact = await fetchSourcifyLayout(
      1,
      codeAddress,
      AbortSignal.timeout(60000)
    );
    associateRuntime(artifact, runtime as Hex);
    const layout = { ...artifact };
    delete layout.runtimeBytecode;
    results.push({
      ...example,
      address,
      codeAddress,
      runtimeHash: keccak256(runtime),
      artifact: layout,
    });
    console.log(
      example.title,
      codeAddress,
      artifact.scopes.reduce(
        (sum, scope) => sum + scope.layout.storage.length,
        0
      ),
      "declarations"
    );
  }
  await mkdir("lib/storage/examples", { recursive: true });
  await writeFile(
    "lib/storage/examples/layouts.v1.json",
    JSON.stringify(
      { version: 1, capturedAt: new Date().toISOString(), examples: results },
      null,
      2
    ) + "\n"
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
