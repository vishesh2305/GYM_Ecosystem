import { describe, expect, it } from "vitest";
import { formatCount, formatPaise } from "./format";

describe("money and numbers, Indian style", () => {
  it("shows paise as rupees with lakh grouping, and paise only when there are some", () => {
    expect(formatPaise(236_000)).toBe("₹2,360");
    expect(formatPaise(12_345_678_90)).toBe("₹1,23,45,678.9");
    expect(formatPaise(150)).toBe("₹1.5");
    expect(formatPaise(0)).toBe("₹0");
    expect(formatPaise(-5_000)).toBe("-₹50");
  });
  it("groups counts the same way", () => {
    expect(formatCount(1_234_567)).toBe("12,34,567");
  });
});
