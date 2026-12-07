import { hmac } from "@noble/hashes/hmac.js";
import { sha1 } from "@noble/hashes/legacy.js";

/** The gym pass (GET /v1/me/gyms/{orgId}/pass): SHA-1, 8 digits, 30-second steps. */
const DIGITS = 8;
const PERIOD_MS = 30_000;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Decode(text: string): Uint8Array {
  const clean = text.replace(/=+$/, "").toUpperCase();
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error(`Not base32: ${char}`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}

/** The code for the 30-second step that contains `now` (RFC 6238). Works offline. */
export function totp(secret: string, now: number): string {
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(Math.floor(now / PERIOD_MS)));
  const mac = hmac(sha1, base32Decode(secret), counter);
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const binary = new DataView(mac.buffer, mac.byteOffset).getUint32(offset) & 0x7fffffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

/** What the pass QR code holds: "gp1.<memberId>.<code>". */
export const passCode = (pass: { qrPrefix: string; secret: string }, now: number) =>
  pass.qrPrefix + totp(pass.secret, now);

export const secondsLeft = (now: number) => Math.ceil((PERIOD_MS - (now % PERIOD_MS)) / 1000);
