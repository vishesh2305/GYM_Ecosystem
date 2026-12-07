import { createDb, type DbHandle } from "@gym/db";
import { and, eq, sql } from "@gym/db/orm";
import { handledEvents, outboxEvents } from "@gym/db/schema";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { createWorker, type WorkerHandle } from "../src/worker/create-worker";
import { gymWithMember, testEnv } from "./helpers";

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

type Invoice = {
  id: string;
  kind: string;
  number: string;
  status: string;
  relatedInvoiceId: string | null;
  membershipId: string | null;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  paidPaise: number;
  creditedPaise: number;
  lines: { description: string }[];
};

/** A member on the ₹2,360 monthly plan (₹1,500 + ₹500 joining fee + 18% GST), with its invoice. */
async function memberWithInvoice() {
  const g = await gymWithMember(api, dbh.db);
  const membership = (await g.enrol((await g.plan({})).id)).json() as { id: string };
  const invoices = async () =>
    (await g.call("GET", `${g.base}/members/${g.member.id}/invoices`)).json() as Invoice[];
  let invoice = {} as Invoice;
  await vi.waitFor(
    async () => {
      [invoice = {} as Invoice] = await invoices();
      expect(invoice.id).toBeTruthy();
    },
    { timeout: 15_000, interval: 100 },
  );
  const pay = (amountPaise: number) =>
    api.inject({
      method: "POST",
      url: `${g.base}/invoices/${invoice.id}/payments`,
      headers: { ...g.owner.headers, "idempotency-key": `pay-${Math.random()}` },
      payload: { method: "cash", amountPaise },
    });
  const cancel = () =>
    g.call("POST", `${g.base}/memberships/${membership.id}/cancel`, { reason: "Moving city" });
  const balance = async () =>
    (await g.call("GET", `${g.base}/members/${g.member.id}/balance`)).json().balancePaise as number;
  const creditNote = async () => {
    let note: Invoice | undefined;
    await vi.waitFor(
      async () => {
        note = (await invoices()).find((i) => i.kind === "credit_note");
        expect(note).toBeDefined();
      },
      { timeout: 15_000, interval: 100 },
    );
    return note as Invoice;
  };
  const reread = async () =>
    (await g.call("GET", `${g.base}/invoices/${invoice.id}`)).json() as Invoice;
  return { g, membership, invoice, invoices, pay, cancel, balance, creditNote, reread };
}

describe("cancelling a membership that is not paid in full", () => {
  it("credits the whole invoice when nothing was paid: the invoice is void and nothing is owed", async () => {
    const t = await memberWithInvoice();
    expect((await t.cancel()).statusCode).toBe(200);

    const note = await t.creditNote();
    expect(note).toMatchObject({
      number: expect.stringMatching(/^CN\//),
      relatedInvoiceId: t.invoice.id,
      membershipId: t.membership.id,
      taxablePaise: 200_000,
      cgstPaise: 18_000,
      sgstPaise: 18_000,
      totalPaise: 236_000,
    });
    expect(note.lines[0]?.description).toMatch(/^Cancelled: Monthly/);
    expect(await t.reread()).toMatchObject({
      status: "void",
      paidPaise: 0,
      creditedPaise: 236_000,
    });
    expect(await t.balance()).toBe(0);
    expect((await t.pay(100)).statusCode).toBe(400);
  });

  it("credits only the unpaid part after a part payment, with GST worked back out of it", async () => {
    const t = await memberWithInvoice();
    expect((await t.pay(100_000)).statusCode).toBe(201);
    await t.cancel();

    const note = await t.creditNote();
    expect(note).toMatchObject({
      taxablePaise: 115_254,
      cgstPaise: 10_373,
      sgstPaise: 10_373,
      totalPaise: 136_000,
    });
    expect(await t.reread()).toMatchObject({
      status: "paid",
      paidPaise: 100_000,
      creditedPaise: 136_000,
    });
    expect(await t.balance()).toBe(0);
    const dues = (await t.g.call("GET", `${t.g.base}/reports/dues`)).json();
    expect(dues).toMatchObject({ duePaise: 0, invoices: 0 });
  });

  it("issues no credit note when the invoice was already paid (refunds are a separate step)", async () => {
    const t = await memberWithInvoice();
    await t.pay(236_000);
    await t.cancel();

    // Wait until billing has handled the cancellation, then check it changed nothing.
    await vi.waitFor(
      async () => {
        const [row] = await dbh.db
          .select({ n: sql<number>`count(*)::int` })
          .from(handledEvents)
          .innerJoin(outboxEvents, eq(outboxEvents.id, handledEvents.eventId))
          .where(
            and(
              eq(outboxEvents.type, "membership.cancelled"),
              eq(handledEvents.handler, "billing.credit-note-for-cancellation"),
              sql`${outboxEvents.payload}->>'membershipId' = ${t.membership.id}`,
            ),
          );
        expect(row?.n).toBe(1);
      },
      { timeout: 15_000, interval: 100 },
    );
    expect((await t.invoices()).map((i) => i.kind)).toEqual(["invoice"]);
    expect(await t.reread()).toMatchObject({ status: "paid", creditedPaise: 0 });
  });
});
