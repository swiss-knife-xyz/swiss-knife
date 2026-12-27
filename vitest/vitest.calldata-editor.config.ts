import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("..", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    environment: "jsdom",
    include: [
      "lib/calldataEditor.spec.ts",
      "lib/calldataEditor.correctness.spec.ts",
      "components/calldata/EditableCalldata.spec.tsx",
      "app/calldata/cowswap/CoWSwapVerifyPage.spec.tsx",
    ],
    maxWorkers: 1,
    fileParallelism: false,
  },
});
