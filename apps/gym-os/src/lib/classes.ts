import { addDays, todayIn } from "./desk";
import { gymTimeToIso } from "./leads";

/** 0 = Sunday, as the API counts. */
export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** The order gyms in India read a week in. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function weekdaysLabel(days: number[]): string {
  if (days.length === 7) return "Every day";
  return WEEK_ORDER.filter((d) => days.includes(d))
    .map((d) => WEEKDAY_NAMES[d])
    .join(", ");
}

/** Seven of the gym's days starting `today` plus `weeks` weeks, as an API time range and calendar dates. */
export function weekRange(today: string, weeks: number, timeZone: string) {
  const first = addDays(today, weeks * 7);
  const midnight = (date: string) => gymTimeToIso(`${date}T00:00`, timeZone) ?? "";
  return { from: midnight(first), to: midnight(addDays(first, 7)), first, last: addDays(first, 6) };
}

/** Sessions (already in time order) grouped by the gym's calendar date. */
export function byDay<T extends { startsAt: string }>(sessions: T[], timeZone: string) {
  const groups: { date: string; sessions: T[] }[] = [];
  for (const s of sessions) {
    const date = todayIn(timeZone, new Date(s.startsAt));
    const last = groups.at(-1);
    if (last?.date === date) last.sessions.push(s);
    else groups.push({ date, sessions: [s] });
  }
  return groups;
}

/** "6:30 pm" on the gym's clock. */
export const timeOf = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone }).format(
    new Date(iso),
  );

/** "Mon 7 Dec" for a calendar date. */
export const dayLabel = (isoDate: string) =>
  new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));

/** A timetable time "18:30" → "6:30 pm". */
export const clockLabel = (hhmm: string) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(
    new Date(`1970-01-01T${hhmm.slice(0, 5)}:00Z`),
  );
