/** Words and numbers members see: rupees, calendar dates, what they owe, their membership. */

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

/** Amounts are integer paise (₹1 = 100 paise). */
export const formatPaise = (paise: number) => rupees.format(paise / 100);

const dates = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
/** "2026-12-07" → "7 Dec 2026". A calendar date: no time zone may move it to another day. */
export const formatDate = (isoDate: string) => dates.format(new Date(`${isoDate}T00:00:00Z`));

/** "Mon, 7 Dec, 6:30 pm" on the phone's clock (members are near their gym). */
export const formatWhen = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

/** What is still owed on an invoice. Credit notes and settled or voided invoices owe nothing. */
export function dueOf(invoice: {
  kind: string;
  status: string;
  totalPaise: number;
  paidPaise: number;
  creditedPaise: number;
}): number {
  if (invoice.kind !== "invoice" || invoice.status === "paid" || invoice.status === "void")
    return 0;
  return Math.max(0, invoice.totalPaise - invoice.paidPaise - invoice.creditedPaise);
}

type Membership = { planName: string; status: string; startDate: string; endDate: string };

/** The membership that matters today: the one running, else the next one to start. */
export function membershipLine(m: Membership | undefined, today: string): string {
  if (!m) return "No membership running";
  if (m.status === "frozen") return `${m.planName} is frozen`;
  if (m.startDate > today) return `${m.planName}, starts ${formatDate(m.startDate)}`;
  const trial = m.status === "trial" ? " (trial)" : "";
  return `${m.planName}${trial}, until ${formatDate(m.endDate)}`;
}

/** Of the member's memberships (newest first), the running one, or else the next to start. */
export function currentMembership<T extends Membership>(list: T[], today: string): T | undefined {
  const live = list.filter((m) => ["active", "trial", "frozen", "pending"].includes(m.status));
  return (
    live.find((m) => m.startDate <= today && m.endDate >= today) ??
    live
      .filter((m) => m.startDate > today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
  );
}

/** Today's date (YYYY-MM-DD) on the phone's clock. */
export const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA").format(now);
