import { describe, expect, it } from "vitest";
import {
  dueOf,
  formatDate,
  parseRupees,
  paiseToRupees,
  refusalText,
  renewalStart,
  todayIn,
} from "./desk";

describe("amounts typed at the desk", () => {
  it("reads rupees, with or without the symbol, commas and paise", () => {
    expect(parseRupees("1500")).toBe(150_000);
    expect(parseRupees(" ₹1,500.5 ")).toBe(150_050);
    expect(parseRupees("1,00,000.05")).toBe(10_000_005);
    expect(parseRupees("0")).toBe(0);
  });

  it("refuses what is not an amount", () => {
    for (const text of ["", " ", "abc", "-5", "1.234", "1e3", "12..5", "₹"])
      expect(parseRupees(text)).toBeNull();
  });

  it("writes paise back as rupees for editing", () => {
    expect(paiseToRupees(150_000)).toBe("1500");
    expect(paiseToRupees(150_050)).toBe("1500.50");
    expect(paiseToRupees(5)).toBe("0.05");
  });
});

describe("what is still owed on an invoice", () => {
  const invoice = {
    kind: "invoice",
    status: "partially_paid",
    totalPaise: 236_000,
    paidPaise: 100_000,
    creditedPaise: 0,
  };
  it("is the total less what was paid", () => {
    expect(dueOf({ ...invoice })).toBe(136_000);
    expect(dueOf({ ...invoice, status: "issued", paidPaise: 0 })).toBe(236_000);
  });
  it("is less what a credit note took off", () => {
    expect(dueOf({ ...invoice, creditedPaise: 36_000 })).toBe(100_000);
  });
  it("is nothing for paid or void invoices and for credit notes", () => {
    expect(dueOf({ ...invoice, status: "paid", paidPaise: 236_000 })).toBe(0);
    expect(dueOf({ ...invoice, status: "void" })).toBe(0);
    expect(dueOf({ ...invoice, kind: "credit_note", status: "issued" })).toBe(0);
  });
});

describe("renewing a membership", () => {
  const m = (status: string, endDate: string) => ({ status, endDate });
  it("starts the day after the running membership ends", () => {
    expect(
      renewalStart([m("active", "2026-12-31"), m("expired", "2026-01-31")], "2026-12-07"),
    ).toBe("2027-01-01");
    expect(
      renewalStart([m("frozen", "2027-02-28"), m("pending", "2027-03-31")], "2026-12-07"),
    ).toBe("2027-04-01");
  });
  it("starts today when nothing runs past today", () => {
    expect(
      renewalStart([m("expired", "2026-11-30"), m("cancelled", "2027-05-01")], "2026-12-07"),
    ).toBe("2026-12-07");
    expect(renewalStart([], "2026-12-07")).toBe("2026-12-07");
    // Ends today: the next one starts tomorrow, not on the same day.
    expect(renewalStart([m("active", "2026-12-07")], "2026-12-07")).toBe("2026-12-08");
  });
});

describe("dates", () => {
  it("knows today in the gym's time zone", () => {
    // 20:00 UTC on 6 Dec is already 7 Dec in India.
    const now = new Date("2026-12-06T20:00:00Z");
    expect(todayIn("Asia/Kolkata", now)).toBe("2026-12-07");
    expect(todayIn("UTC", now)).toBe("2026-12-06");
  });
  it("shows a date the same everywhere", () => {
    expect(formatDate("2026-12-07")).toBe("7 Dec 2026");
  });
});

describe("why a check-in was refused", () => {
  it("says it in plain words, with a fallback for reasons added later", () => {
    expect(refusalText("dues_unpaid")).toMatch(/unpaid/);
    expect(refusalText("membership_paused")).toMatch(/frozen/);
    expect(refusalText("no_active_membership")).toMatch(/no running membership/i);
    expect(refusalText("wrong_branch")).toMatch(/branch/);
    expect(refusalText(null)).toMatch(/not allowed/i);
  });
});
