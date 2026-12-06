import { describe, expect, it } from "vitest";
import { ApiError, messageOf } from "./api";

const problem = { type: "about:blank", title: "Bad Request", status: 400 };

describe("messages for people", () => {
  it("names the fields a form got wrong", () => {
    const error = new ApiError(400, {
      ...problem,
      errors: [
        { path: "gstin", message: "Enter a valid 15-character GSTIN" },
        { path: "branch.city", message: "Too small" },
      ],
    });
    expect(messageOf(error)).toBe(
      "gstin: Enter a valid 15-character GSTIN. branch.city: Too small",
    );
  });

  it("uses the API's explanation, asks to wait after too many tries, and covers network failures", () => {
    expect(messageOf(new ApiError(404, { ...problem, detail: "Invoice not found" }))).toBe(
      "Invoice not found",
    );
    expect(messageOf(new ApiError(429, problem))).toMatch(/wait a minute/);
    expect(messageOf(new TypeError("Failed to fetch"))).toMatch(/check your connection/);
  });
});
