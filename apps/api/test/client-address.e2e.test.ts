import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { randomIp, testEnv } from "./helpers";

/**
 * Which address the request limits count against. Proxies append to X-Forwarded-For and keep whatever the
 * caller sent, so only addresses added by a proxy we run behind may count; anything else would let a caller
 * pick a fresh address for every request.
 */
async function statuses(trustProxy: string, requests: Record<string, string>[]) {
  const { app } = await createApp(testEnv({ TRUST_PROXY: trustProxy, RATE_LIMIT_MAX: "2" }));
  // One connection address per run, so runs never share a counter in Redis.
  const remoteAddress = randomIp();
  try {
    const out: number[] = [];
    for (const headers of requests)
      out.push(
        (await app.inject({ method: "GET", url: "/v1/health", headers, remoteAddress })).statusCode,
      );
    return out;
  } finally {
    await app.close();
  }
}

describe("the client address behind proxies", () => {
  it("behind Cloudflare, counts the address Cloudflare saw and ignores X-Forwarded-For", async () => {
    const client = randomIp();
    expect(
      await statuses("cloudflare", [
        { "cf-connecting-ip": client, "x-forwarded-for": randomIp() },
        { "cf-connecting-ip": client, "x-forwarded-for": randomIp() },
        { "cf-connecting-ip": client, "x-forwarded-for": randomIp() },
        { "cf-connecting-ip": randomIp(), "x-forwarded-for": randomIp() },
      ]),
    ).toEqual([200, 200, 429, 200]);
  });

  it("behind a load balancer (one hop), counts the address it appended, not what the caller sent", async () => {
    const client = randomIp();
    expect(
      await statuses("1", [
        { "x-forwarded-for": `${randomIp()}, ${client}` },
        { "x-forwarded-for": `${randomIp()}, ${client}` },
        { "x-forwarded-for": `${randomIp()}, ${client}` },
      ]),
    ).toEqual([200, 200, 429]);
  });

  it("with no proxy, counts the connection's address whatever headers the caller sends", async () => {
    expect(
      await statuses("false", [
        { "x-forwarded-for": randomIp(), "cf-connecting-ip": randomIp() },
        { "x-forwarded-for": randomIp(), "cf-connecting-ip": randomIp() },
        { "x-forwarded-for": randomIp(), "cf-connecting-ip": randomIp() },
      ]),
    ).toEqual([200, 200, 429]);
  });

  it("refuses a setting it does not know", () => {
    expect(() => testEnv({ TRUST_PROXY: "maybe" })).toThrow(/TRUST_PROXY/);
    expect(testEnv({ TRUST_PROXY: "1" }).TRUST_PROXY).toBe(1);
    expect(testEnv({ TRUST_PROXY: "cloudflare" }).TRUST_PROXY).toBe("cloudflare");
    expect(testEnv({}).TRUST_PROXY).toBe(false);
  });
});
