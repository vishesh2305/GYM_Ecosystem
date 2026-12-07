import { describe, expect, it } from "vitest";
import { everyDay, heatmap, percent } from "./reports";

describe("heatmap", () => {
  it("lays visits out Monday to Sunday over the hours anyone came, with the busiest count", () => {
    const grid = heatmap([
      { weekday: 1, hour: 7, visits: 4 },
      { weekday: 0, hour: 19, visits: 9 },
      { weekday: 1, hour: 18, visits: 2 },
    ]);
    expect(grid.hours).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(grid.max).toBe(9);
    expect(grid.rows.map((r) => r.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(grid.rows[0]?.visits[0]).toBe(4); // Monday 7:00
    expect(grid.rows[6]?.visits.at(-1)).toBe(9); // Sunday 19:00
    expect(grid.rows[1]?.visits.every((v) => v === 0)).toBe(true);
  });

  it("is empty when nobody came", () => {
    expect(heatmap([])).toEqual({ hours: [], max: 0, rows: [] });
  });
});

describe("percent", () => {
  it("rounds to a whole percent and never divides by zero", () => {
    expect(percent(2, 3)).toBe("67%");
    expect(percent(0, 0)).toBe("–");
  });
});

describe("everyDay", () => {
  it("fills days without payments with zero, ends included", () => {
    expect(
      everyDay("2026-12-30", "2027-01-01", [{ date: "2026-12-31", collectedPaise: 500 }]),
    ).toEqual([
      { date: "2026-12-30", collectedPaise: 0 },
      { date: "2026-12-31", collectedPaise: 500 },
      { date: "2027-01-01", collectedPaise: 0 },
    ]);
  });
});
