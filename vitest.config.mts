import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Same "@/…" imports as the app (tsconfig.json paths).
    alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) }],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      // All application code, including files no test imports yet.
      include: ["app/**", "components/**", "lib/**", "proxy.ts"],
      // cobertura: the format GitHub Code Quality reads; html: report to browse locally.
      reporter: ["text-summary", "html", "cobertura"],
      // Raised step by step towards 80 as tests are added, never lowered.
      // 48: lib/services tested (measured 48.22 %).
      // 52: lib/actions, data, format, validation and demo tested (measured 52.63 %).
      thresholds: { lines: 52 },
    },
  },
});
