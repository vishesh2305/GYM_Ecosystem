// Runs the load test (infra/load) briefly against a real API, so the script keeps working as the API changes.
// The full-size run is on staging: infra/load/README.md.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DbHandle } from "@gym/db";
import { createApp } from "../src/app";
import { loadDemo } from "../src/platform/demo";
import { testEnv } from "./helpers";

const SCRIPT = new URL("../../../infra/load/load-test.js", import.meta.url);
const OTP = "246802";
// The first demo members with a running membership (seed.ts).
const PHONES = ["+919910000001", "+919910000002"];
const WEBHOOK_SECRET = "load-webhook-secret";

let api: Awaited<ReturnType<typeof createApp>>["app"];
let dbh: DbHandle;
let kioskToken: string;

beforeAll(async () => {
  const env = testEnv({
    DEPLOY_ENV: "staging",
    OTP_TEST_NUMBERS: PHONES.map((p) => `${p}:${OTP}`).join(","),
    OTP_MAX_PER_WINDOW: "1000",
    RATE_LIMIT_MAX: "100000",
    RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
  });
  ({ app: api } = await createApp(env));
  await api.listen({ port: 0, host: "0.0.0.0" });
  dbh = createDb(env.DATABASE_URL);
  kioskToken = await loadDemo(dbh.db);
});
afterAll(async () => {
  await api.close();
  await dbh.pool.end();
});

describe("load test", () => {
  it("passes its smoke profile against a running API", async () => {
    const { port } = api.getHttpServer().address() as AddressInfo;
    const env = {
      BASE_URL: `http://host.docker.internal:${port}`,
      PROFILE: "smoke",
      MEMBERS: String(PHONES.length),
      // Sign-in codes are limited to 10 a minute per address, shared with the synthetic check's k6 run
      // (same Docker address, same Redis): 2 members plus 1 sign-in keeps both well under it.
      LOGINS_PER_MIN: "3",
      LOAD_OTP: OTP,
      KIOSK_TOKEN: kioskToken,
      WEBHOOK_SECRET,
    };
    const args = ["run", "--rm", "-i", "--add-host=host.docker.internal:host-gateway"];
    for (const [k, v] of Object.entries(env)) args.push("-e", `${k}=${v}`);
    args.push("grafana/k6:2.3.0", "run", "--quiet", "--no-color", "-");
    const child = promisify(execFile)("docker", args, { timeout: 120_000 });
    child.child.stdin?.end(readFileSync(SCRIPT));
    // On failure, show k6's report (which checks or thresholds failed) instead of only its exit code.
    const { stdout } = await child.catch((e: { stdout?: string }) => {
      throw new Error(e.stdout ?? String(e));
    });
    for (const name of [
      "kiosk answered",
      "signed in",
      "notification accepted",
      "home screen loaded",
    ])
      expect(stdout).toContain(`✓ ${name}`);
    expect(stdout).not.toContain("✗");
  }, 180_000);
});
