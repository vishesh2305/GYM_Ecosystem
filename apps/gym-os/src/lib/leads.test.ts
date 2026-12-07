import { describe, expect, it } from "vitest";
import { STAGES, gymTimeToIso, isoToGymTime } from "./leads";

describe("gymTimeToIso", () => {
  it("reads a date and time on the gym's clock, whatever the browser's time zone", () => {
    expect(gymTimeToIso("2026-12-08T07:00", "Asia/Kolkata")).toBe("2026-12-08T01:30:00.000Z");
    expect(gymTimeToIso("2026-12-08T03:00", "Asia/Kolkata")).toBe("2026-12-07T21:30:00.000Z");
    expect(gymTimeToIso("2026-12-08T07:00", "UTC")).toBe("2026-12-08T07:00:00.000Z");
  });

  it("follows summer time where a zone has it", () => {
    expect(gymTimeToIso("2026-07-01T12:00", "America/New_York")).toBe("2026-07-01T16:00:00.000Z");
    expect(gymTimeToIso("2026-01-15T12:00", "America/New_York")).toBe("2026-01-15T17:00:00.000Z");
  });

  it("gives null for an empty or broken value", () => {
    expect(gymTimeToIso("", "Asia/Kolkata")).toBeNull();
    expect(gymTimeToIso("tomorrow", "Asia/Kolkata")).toBeNull();
  });
});

describe("isoToGymTime", () => {
  it("is the value a date-time field shows, on the gym's clock", () => {
    expect(isoToGymTime("2026-12-07T21:30:00.000Z", "Asia/Kolkata")).toBe("2026-12-08T03:00");
    const back = isoToGymTime("2026-07-01T16:00:00Z", "America/New_York");
    expect(gymTimeToIso(back, "America/New_York")).toBe("2026-07-01T16:00:00.000Z");
  });
});

it("names every stage, in pipeline order", () => {
  expect(Object.values(STAGES)).toEqual([
    "New",
    "Contacted",
    "Trial booked",
    "Trial done",
    "Joined",
    "Lost",
  ]);
});
