/** Lead stages in pipeline order, with the words staff see. */
export const STAGES = {
  new: "New",
  contacted: "Contacted",
  trial_booked: "Trial booked",
  trial_done: "Trial done",
  won: "Joined",
  lost: "Lost",
} as const;
export type Stage = keyof typeof STAGES;

export const SOURCES = {
  walk_in: "Walk-in",
  phone: "Phone call",
  website: "Website",
  referral: "Referral",
  social: "Social media",
  other: "Other",
} as const;
export type Source = keyof typeof SOURCES;

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** The wall-clock time in `timeZone` at `at`, as UTC milliseconds ("what the gym's clock reads"). */
function wallClock(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const n = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((x) => x.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"));
}

/** "2026-12-08T07:00" on the gym's clock (a date-time field's value) → an ISO instant, or null. */
export function gymTimeToIso(local: string, timeZone: string): string | null {
  const m = LOCAL.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  // Twice: the zone's offset can differ between the first guess and the answer (summer time).
  let at = wanted - (wallClock(wanted, timeZone) - wanted);
  at = wanted - (wallClock(at, timeZone) - at);
  return new Date(at).toISOString();
}

/** An ISO instant → the gym's clock as a date-time field's value ("2026-12-08T07:00"). */
export function isoToGymTime(iso: string, timeZone: string): string {
  return new Date(wallClock(Date.parse(iso), timeZone)).toISOString().slice(0, 16);
}
