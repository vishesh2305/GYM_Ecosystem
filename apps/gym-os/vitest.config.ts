import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["worker/**/*.test.ts", "src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      // The parts with rules: the Worker (tokens, cookies, cross-site checks) and the browser's API client.
      include: [
        "worker/proxy.ts",
        "src/lib/session.ts",
        "src/lib/format.ts",
        "src/lib/desk.ts",
        "src/lib/kiosk.ts",
        "src/lib/leads.ts",
        "src/lib/classes.ts",
        "src/lib/reports.ts",
        "src/lib/pay.ts",
      ],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
