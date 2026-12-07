import { describe, expect, it } from "vitest";
import { doorText, freshScan, isPassCode } from "./kiosk";

describe("what the door tells a member who cannot come in", () => {
  it("speaks to the member, not to staff", () => {
    expect(doorText("dues_unpaid")).toBe("There are unpaid dues. Please see the front desk.");
    expect(doorText("membership_paused")).toBe(
      "Your membership is paused. Please see the front desk.",
    );
  });
  it("falls back to the front desk for reasons it does not know", () => {
    expect(doorText("something_new")).toBe("Please see the front desk.");
    expect(doorText(null)).toBe("Please see the front desk.");
  });
});

describe("gym pass codes", () => {
  const code = "gp1.01930000-0000-7000-8000-000000000001.12345678";
  it("knows a pass code from any other QR code or typing", () => {
    expect(isPassCode(code)).toBe(true);
    expect(isPassCode(` ${code}\n`)).toBe(true);
    expect(isPassCode("https://example.com")).toBe(false);
    expect(isPassCode("gp1.01930000-0000-7000-8000-000000000001.1234")).toBe(false);
  });
});

describe("camera reads", () => {
  it("sends a code once, though the camera sees it many times a second", () => {
    expect(freshScan("a", null, 1000)).toBe(true);
    expect(freshScan("a", { code: "a", at: 1000 }, 5000)).toBe(false);
    expect(freshScan("b", { code: "a", at: 1000 }, 1500)).toBe(true);
    expect(freshScan("a", { code: "a", at: 1000 }, 11_001)).toBe(true);
  });
});
