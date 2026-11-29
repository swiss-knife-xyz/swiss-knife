import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("..", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: [
      "lib/storage/**/*.spec.ts",
      "app/api/storage/**/*.spec.ts",
      "app/storage/**/*.spec.tsx",
      "components/storage/**/*.spec.tsx",
    ],
    maxWorkers: 1,
    fileParallelism: false,
  },
});
