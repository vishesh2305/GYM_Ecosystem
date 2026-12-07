import { WEEK_ORDER } from "./classes";
import { addDays } from "./desk";

type Cell = { weekday: number; hour: number; visits: number };

/** Visits by weekday (rows, Monday first) and hour (columns, from the first to the last hour anyone came). */
export function heatmap(cells: Cell[]) {
  const busy = cells.filter((c) => c.visits > 0);
  if (busy.length === 0) return { hours: [] as number[], max: 0, rows: [] };
  const hoursOf = busy.map((c) => c.hour);
  const first = Math.min(...hoursOf);
  const hours = Array.from({ length: Math.max(...hoursOf) - first + 1 }, (_, i) => first + i);
  const rows = WEEK_ORDER.map((weekday) => ({
    weekday,
    visits: hours.map(
      (hour) => busy.find((c) => c.weekday === weekday && c.hour === hour)?.visits ?? 0,
    ),
  }));
  return { hours, max: Math.max(...busy.map((c) => c.visits)), rows };
}

export const percent = (part: number, whole: number) =>
  whole === 0 ? "–" : `${Math.round((part / whole) * 100)}%`;

export const DUE_BUCKETS = {
  not_due: "Not yet due",
  "1_30": "1–30 days late",
  "31_60": "31–60 days late",
  "61_90": "61–90 days late",
  "90_plus": "Over 90 days late",
} as const;

export const METHODS: Record<string, string> = {
  cash: "Cash",
  upi_qr: "UPI",
  card_terminal: "Card",
  online: "Online",
  autopay: "Autopay",
};

/** Money collected on every date from `from` to `to`: the report lists only days with payments. */
export function everyDay(
  from: string,
  to: string,
  days: { date: string; collectedPaise: number }[],
) {
  const out: { date: string; collectedPaise: number }[] = [];
  for (let date = from; date <= to; date = addDays(date, 1))
    out.push({ date, collectedPaise: days.find((d) => d.date === date)?.collectedPaise ?? 0 });
  return out;
}
