import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      // The parts with rules: sign-in tokens, the pass code, money and dates.
      include: ["src/lib/session.ts", "src/lib/totp.ts", "src/lib/format.ts"],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
