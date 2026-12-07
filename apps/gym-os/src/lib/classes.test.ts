import { describe, expect, it } from "vitest";
import { byDay, clockLabel, dayLabel, timeOf, weekRange, weekdaysLabel } from "./classes";

describe("weekdaysLabel", () => {
  it("names the days in week order, Monday first", () => {
    expect(weekdaysLabel([5, 1, 3])).toBe("Mon, Wed, Fri");
    expect(weekdaysLabel([0, 6])).toBe("Sat, Sun");
    expect(weekdaysLabel([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
  });
});

describe("weekRange", () => {
  it("covers seven of the gym's days from midnight, moved by whole weeks", () => {
    expect(weekRange("2026-12-07", 0, "Asia/Kolkata")).toEqual({
      from: "2026-12-06T18:30:00.000Z",
      to: "2026-12-13T18:30:00.000Z",
      first: "2026-12-07",
      last: "2026-12-13",
    });
    expect(weekRange("2026-12-07", -1, "Asia/Kolkata").first).toBe("2026-11-30");
  });
});

describe("byDay", () => {
  it("groups sessions by the gym's calendar date, not UTC", () => {
    const s = (id: string, startsAt: string) => ({ id, startsAt });
    // 19:00 UTC on the 7th is 00:30 on the 8th in India.
    const groups = byDay(
      [
        s("a", "2026-12-07T01:00:00.000Z"),
        s("b", "2026-12-07T19:00:00.000Z"),
        s("c", "2026-12-08T02:00:00.000Z"),
      ],
      "Asia/Kolkata",
    );
    expect(groups.map((g) => [g.date, g.sessions.map((x) => x.id)])).toEqual([
      ["2026-12-07", ["a"]],
      ["2026-12-08", ["b", "c"]],
    ]);
  });
});

describe("labels", () => {
  it("show times on the gym's clock and dates as calendar days", () => {
    expect(timeOf("2026-12-07T13:00:00.000Z", "Asia/Kolkata")).toBe("6:30 pm");
    expect(dayLabel("2026-12-07")).toBe("Mon, 7 Dec");
    expect(clockLabel("18:30")).toBe("6:30 pm");
    expect(clockLabel("06:05:00")).toBe("6:05 am");
  });
});
