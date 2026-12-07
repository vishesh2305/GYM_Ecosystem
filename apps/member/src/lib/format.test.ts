import { describe, expect, it } from "vitest";
import {
  currentMembership,
  dueOf,
  formatDate,
  formatPaise,
  formatWhen,
  membershipLine,
  today,
} from "./format";

describe("money and dates", () => {
  it("shows rupees from paise and calendar dates without moving the day", () => {
    expect(formatPaise(150050)).toBe("₹1,500.5");
    expect(formatPaise(100000000)).toBe("₹10,00,000");
    expect(formatDate("2026-12-07")).toBe("7 Dec 2026");
  });

  it("owes nothing on credit notes, paid or void invoices, and never less than zero", () => {
    const inv = {
      kind: "invoice",
      status: "issued",
      totalPaise: 1000,
      paidPaise: 300,
      creditedPaise: 200,
    };
    expect(dueOf(inv)).toBe(500);
    expect(dueOf({ ...inv, kind: "credit_note" })).toBe(0);
    expect(dueOf({ ...inv, status: "paid" })).toBe(0);
    expect(dueOf({ ...inv, status: "void" })).toBe(0);
    expect(dueOf({ ...inv, paidPaise: 900 })).toBe(0);
  });
});

describe("membershipLine", () => {
  const m = { planName: "Monthly", startDate: "2026-12-01", endDate: "2026-12-31" };
  it("says what the member's membership lets them do today", () => {
    expect(membershipLine({ ...m, status: "active" }, "2026-12-07")).toBe(
      "Monthly, until 31 Dec 2026",
    );
    expect(membershipLine({ ...m, status: "trial" }, "2026-12-07")).toBe(
      "Monthly (trial), until 31 Dec 2026",
    );
    expect(membershipLine({ ...m, status: "frozen" }, "2026-12-07")).toBe("Monthly is frozen");
    expect(membershipLine({ ...m, status: "pending", startDate: "2027-01-01" }, "2026-12-07")).toBe(
      "Monthly, starts 1 Jan 2027",
    );
    expect(membershipLine(undefined, "2026-12-07")).toBe("No membership running");
  });
});

describe("currentMembership", () => {
  const m = (status: string, startDate: string, endDate: string) => ({
    planName: status,
    status,
    startDate,
    endDate,
  });
  it("picks the running membership, else the next to start, never a cancelled or ended one", () => {
    const list = [
      m("pending", "2027-01-01", "2027-01-31"),
      m("active", "2026-12-01", "2026-12-31"),
    ];
    expect(currentMembership(list, "2026-12-07")?.status).toBe("active");
    expect(currentMembership(list, "2026-12-31")?.status).toBe("active");
    expect(currentMembership(list.slice(0, 1), "2026-12-07")?.status).toBe("pending");
    expect(
      currentMembership([m("cancelled", "2026-12-01", "2026-12-31")], "2026-12-07"),
    ).toBeUndefined();
    expect(
      currentMembership([m("expired", "2026-11-01", "2026-11-30")], "2026-12-07"),
    ).toBeUndefined();
    expect(today(new Date(2026, 11, 7, 23, 59))).toBe("2026-12-07");
  });
});

describe("formatWhen", () => {
  it("shows a session's start with the weekday", () => {
    expect(formatWhen(new Date(2026, 11, 7, 18, 30).toISOString())).toBe("Mon, 7 Dec, 6:30 pm");
  });
});
