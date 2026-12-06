import { createDb, type DbHandle } from "@gym/db";
import { and, eq } from "@gym/db/orm";
import { auditLog } from "@gym/db/schema";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { createWorker, type WorkerHandle } from "../src/worker/create-worker";
import { gymWithMember, razorpayWebhook, signedInUser, testEnv } from "./helpers";

let api: Awaited<ReturnType<typeof createApp>>["app"];
let dbh: DbHandle;
let worker: WorkerHandle;

beforeAll(async () => {
  ({ app: api } = await createApp(testEnv()));
  dbh = createDb(testEnv().DATABASE_URL);
  worker = await createWorker(testEnv({ OUTBOX_POLL_MS: "50" }));
});
afterAll(async () => {
  await worker.close();
  await api.close();
  await dbh.pool.end();
});

type Gym = Awaited<ReturnType<typeof gymWithMember>>;

/**
 * A gym whose member signed up to the monthly plan (₹1,500 + ₹500 joining fee + 18% GST = ₹2,360) and is
 * signed in to the app with the email the gym has on file.
 */
async function memberInApp() {
  const g = await gymWithMember(api, dbh.db);
  const orgId = g.base.split("/").at(-1) ?? "";
  const email = `asha${String(Math.random()).slice(2)}@example.com`;
  expect((await g.call("PATCH", `${g.base}/members/${g.member.id}`, { email })).statusCode).toBe(
    200,
  );
  expect((await g.enrol((await g.plan({})).id)).statusCode).toBe(201);
  const me = await signedInUser(api, dbh.db, { email });
  const mine = `/v1/me/gyms/${orgId}`;
  const call = (method: string, url: string) =>
    api.inject({ method, url: `${mine}${url}`, headers: me.headers });
  let invoice: { id: string; totalPaise: number; status: string } | undefined;
  await vi.waitFor(
    async () => {
      [invoice] = (await call("GET", "/invoices")).json();
      expect(invoice).toBeDefined();
    },
    { timeout: 15_000, interval: 100 },
  );
  if (!invoice) throw new Error("no invoice");
  return { g, orgId, me, mine, call, invoice };
}

/** A second member at gym `g` with an unpaid invoice of their own. */
async function anotherMembersInvoice(g: Gym): Promise<string> {
  const other = (
    await g.call("POST", `${g.base}/members`, { name: "Ravi", homeBranchId: g.branch.id })
  ).json();
  const planId = (await g.plan({ name: "Quarterly" })).id;
  await g.call("POST", `${g.base}/members/${other.id}/memberships`, { planId });
  let id = "";
  await vi.waitFor(
    async () => {
      [{ id } = { id: "" }] = (
        await g.call("GET", `${g.base}/members/${other.id}/invoices`)
      ).json();
      expect(id).not.toBe("");
    },
    { timeout: 15_000, interval: 100 },
  );
  return id;
}

describe("a member's own membership and money in the app", () => {
  it("shows my membership at this gym: plan, dates and status", async () => {
    const t = await memberInApp();
    const res = await t.call("GET", "/memberships");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([
      expect.objectContaining({
        memberId: t.g.member.id,
        planName: "Monthly",
        status: "active",
        totalPaise: 236_000,
      }),
    ]);
  });

  it("shows my invoices, what I owe, and a printable receipt", async () => {
    const t = await memberInApp();
    expect(t.invoice).toMatchObject({ totalPaise: 236_000, status: "issued" });
    expect((await t.call("GET", "/balance")).json()).toEqual({ balancePaise: 236_000 });
    const pdf = await t.call("GET", `/invoices/${t.invoice.id}/pdf`);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("lets me pay online; the invoice is paid once the gateway confirms", async () => {
    const t = await memberInApp();
    const started = await t.call("POST", `/invoices/${t.invoice.id}/pay-online`);
    expect(started.statusCode).toBe(201);
    const order = started.json();
    expect(order).toMatchObject({ gateway: "fake", amountPaise: 236_000, currency: "INR" });
    expect((await razorpayWebhook(api, "payment.captured", order)).statusCode).toBe(200);
    expect((await t.call("GET", "/invoices")).json()[0].status).toBe("paid");
    expect((await t.call("GET", "/balance")).json()).toEqual({ balancePaise: 0 });
    expect((await t.call("POST", `/invoices/${t.invoice.id}/pay-online`)).statusCode).toBe(400);
  });

  it("lets me set up AutoPay, see it, and turn it off", async () => {
    const t = await memberInApp();
    expect((await t.call("GET", "/autopay")).statusCode).toBe(404);
    const started = await t.call("POST", `/invoices/${t.invoice.id}/pay-autopay`);
    expect(started.statusCode).toBe(201);
    const order = started.json();
    expect(order).toMatchObject({ amountPaise: 236_000, recurring: true });
    expect((await t.call("GET", "/autopay")).json()).toMatchObject({
      id: order.mandateId,
      status: "pending",
    });
    await razorpayWebhook(api, "payment.captured", order, { extra: { token_id: "token_me" } });
    expect((await t.call("GET", "/autopay")).json()).toMatchObject({ status: "active" });
    // The gym sees the same AutoPay.
    expect((await t.g.call("GET", `${t.g.base}/members/${t.g.member.id}/autopay`)).json().id).toBe(
      order.mandateId,
    );

    expect((await t.call("DELETE", "/autopay")).statusCode).toBe(204);
    expect((await t.call("GET", "/autopay")).statusCode).toBe(404);
    const audits = await dbh.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, t.g.member.id), eq(auditLog.actorType, "member")));
    expect(audits.map((a) => a.action).sort()).toEqual(["autopay.cancelled", "autopay.requested"]);
    expect(audits.every((a) => a.actorId === t.me.user.id)).toBe(true);
  });

  it("keeps out other members' invoices, other gyms, and people not signed in", async () => {
    const t = await memberInApp();
    const theirs = await anotherMembersInvoice(t.g);
    for (const [method, url] of [
      ["GET", `/invoices/${theirs}/pdf`],
      ["POST", `/invoices/${theirs}/pay-online`],
      ["POST", `/invoices/${theirs}/pay-autopay`],
    ] as const)
      expect((await t.call(method, url)).statusCode).toBe(404);
    expect((await t.call("GET", "/invoices")).json().map((i: { id: string }) => i.id)).toEqual([
      t.invoice.id,
    ]);

    const elsewhere = await gymWithMember(api, dbh.db);
    const notMine = `/v1/me/gyms/${elsewhere.base.split("/").at(-1)}`;
    for (const path of ["/memberships", "/invoices", "/balance", "/autopay"])
      expect(
        (await api.inject({ method: "GET", url: `${notMine}${path}`, headers: t.me.headers }))
          .statusCode,
      ).toBe(404);
    expect((await api.inject({ method: "GET", url: `${t.mine}/invoices` })).statusCode).toBe(401);
  });
});
