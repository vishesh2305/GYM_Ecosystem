// The free hosting setup (Render, all-in-one.ts) runs Redis inside the container, so every restart empties it.
// Start-up restores the two things only Redis held that matter: recent sign-outs and events not yet handled.
import { createDb, type DbHandle } from "@gym/db";
import { inArray } from "@gym/db/orm";
import { outboxEvents, users } from "@gym/db/schema";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SessionService } from "../src/auth/session.service";
import { createApp } from "../src/app";
import { republishRecent } from "../src/worker/outbox-relay";
import { testEnv } from "./helpers";

let api: Awaited<ReturnType<typeof createApp>>["app"];
let dbh: DbHandle;
let redis: Redis;

beforeAll(async () => {
  ({ app: api } = await createApp(testEnv()));
  dbh = createDb(testEnv().DATABASE_URL);
  redis = new Redis(testEnv().REDIS_URL);
});
afterAll(async () => {
  await api.close();
  await dbh.pool.end();
  redis.disconnect();
});

describe("after Redis restarts empty", () => {
  it("a session signed out just before the restart stays signed out", async () => {
    const [user] = await dbh.db.insert(users).values({ name: "Asha" }).returning();
    if (!user) throw new Error("insert failed");
    const sessions = api.get(SessionService);
    const s = await sessions.createSession(user.id, { amr: ["otp"] });
    const me = () =>
      api.inject({
        method: "GET",
        url: "/v1/me",
        headers: { authorization: `Bearer ${s.accessToken}` },
      });
    await sessions.revoke(s.sessionId, "signed_out");
    expect((await me()).statusCode).toBe(401);

    await redis.del(`auth:revoked:${s.sessionId}`); // what a restart of the in-container Redis does
    expect((await me()).statusCode).toBe(200); // the gap this start-up step closes

    expect(await sessions.restoreRevocations()).toBeGreaterThanOrEqual(1);
    expect((await me()).statusCode).toBe(401);
  });

  it("events relayed in the last day are relayed again; older and pending ones are left alone", async () => {
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
    const [recent, old, pending] = await dbh.db
      .insert(outboxEvents)
      .values([
        { type: "test.recent", payload: {}, publishedAt: hoursAgo(1) },
        { type: "test.old", payload: {}, publishedAt: hoursAgo(48) },
        { type: "test.pending", payload: {} },
      ])
      .returning();
    if (!recent || !old || !pending) throw new Error("insert failed");

    expect(await republishRecent(dbh.db, hoursAgo(24))).toBeGreaterThanOrEqual(1);
    const after = await dbh.db
      .select()
      .from(outboxEvents)
      .where(inArray(outboxEvents.id, [recent.id, old.id, pending.id]));
    const publishedAt = new Map(after.map((r) => [r.id, r.publishedAt]));
    expect(publishedAt.get(recent.id)).toBeNull();
    expect(publishedAt.get(old.id)).toEqual(old.publishedAt);
    expect(publishedAt.get(pending.id)).toBeNull();
  });
});
