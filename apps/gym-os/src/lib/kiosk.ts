/** Rules for the entrance tablet (src/pages/kiosk.tsx). */

const DOOR: Record<string, string> = {
  invalid_code: "This pass is not valid. Open the gym pass in your app and try again.",
  code_already_used: "This code was already used. Wait for the next code and scan again.",
  no_active_membership: "No running membership. Please see the front desk.",
  membership_paused: "Your membership is paused. Please see the front desk.",
  wrong_branch: "Your plan does not cover this branch.",
  dues_unpaid: "There are unpaid dues. Please see the front desk.",
};

/** Why a member cannot come in, in words for the member at the door. */
export const doorText = (reason: string | null) =>
  (reason && DOOR[reason]) ?? "Please see the front desk.";

/** A gym pass QR code: gp1.<member id>.<8-digit code> (ADR 013). */
export const isPassCode = (text: string) =>
  /^gp1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.\d{8}$/i.test(text.trim());

/** The same code seen again within this time is the camera still looking at it, not a new scan. */
const REPEAT_MS = 10_000;

export const freshScan = (code: string, last: { code: string; at: number } | null, now: number) =>
  !last || last.code !== code || now - last.at > REPEAT_MS;
