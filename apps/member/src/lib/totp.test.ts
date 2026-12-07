import { describe, expect, it } from "vitest";
import { base32Decode, passCode, secondsLeft, totp } from "./totp";

// RFC 6238 appendix B, SHA-1: the ASCII key "12345678901234567890", 8 digits, 30-second steps.
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // gitleaks:allow (published test key)

describe("totp", () => {
  it("matches the RFC 6238 test vectors", () => {
    expect(totp(RFC_SECRET, 59_000)).toBe("94287082");
    expect(totp(RFC_SECRET, 1_111_111_109_000)).toBe("07081804");
    expect(totp(RFC_SECRET, 1_234_567_890_000)).toBe("89005924");
    expect(totp(RFC_SECRET, 20_000_000_000_000)).toBe("65353130");
  });

  it("reads base32 with or without padding and in any case", () => {
    expect([...base32Decode("GEZDG===")]).toEqual([0x31, 0x32, 0x33]);
    expect([...base32Decode("gezdg")]).toEqual([0x31, 0x32, 0x33]);
    expect(() => base32Decode("GEZ1")).toThrow();
  });
});

describe("passCode", () => {
  it("is the API's prefix followed by the current code, as the kiosk expects", () => {
    expect(passCode({ qrPrefix: "gp1.m-1.", secret: RFC_SECRET }, 59_000)).toBe("gp1.m-1.94287082");
  });

  it("counts the seconds until the code changes", () => {
    expect(secondsLeft(59_000)).toBe(1);
    expect(secondsLeft(60_000)).toBe(30);
    expect(secondsLeft(60_001)).toBe(30);
  });
});
