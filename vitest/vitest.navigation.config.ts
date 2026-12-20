import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("..", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    environment: "jsdom",
    include: [
      "components/ToolsDrawer.spec.tsx",
      "components/MigrationBanner.spec.tsx",
      "components/WinterQfBanner.spec.tsx",
      "lib/heroOmnibox.spec.ts",
      "lib/nameResolution.spec.ts",
      "components/HomePage/HeroSection/Omnibox.spec.tsx",
    ],
    maxWorkers: 1,
  },
});
