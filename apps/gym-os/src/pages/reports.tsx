import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
import { EmptyRow, TableCard } from "@/components/table-card";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, messageOf, routes } from "@/lib/api";
import { WEEKDAY_NAMES } from "@/lib/classes";
import { addDays, formatDate, todayIn } from "@/lib/desk";
import { formatCount, formatPaise } from "@/lib/format";
import { DUE_BUCKETS, METHODS, everyDay, heatmap, percent } from "@/lib/reports";
import { useGym } from "./gym-layout";

const MAX_DAYS = 366;
type Range = { from: string; to: string };
const getRevenue = (orgId: string, query: Range) =>
  api(routes.revenueReport, { params: { orgId }, query });
const getAttendance = (orgId: string, query: Range & { branchId?: string }) =>
  api(routes.attendanceReport, { params: { orgId }, query });
const getDues = (orgId: string) => api(routes.duesReport, { params: { orgId } });
const getRetention = (orgId: string) =>
  api(routes.retentionReport, { params: { orgId }, query: { months: 12 } });

/** Owner and manager numbers for the whole gym: money in, money due, busy times, members who stay. */
export function ReportsPage() {
  const { org, branchId } = useGym();
  const [today] = useState(() => todayIn(org.timezone));
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const valid = from <= to && from >= addDays(to, -(MAX_DAYS - 1));
  const orgId = org.id;

  const revenue = useQuery({
    queryKey: ["report-revenue", orgId, from, to],
    queryFn: () => getRevenue(orgId, { from, to }),
    enabled: valid,
  });
  const attendance = useQuery({
    queryKey: ["report-attendance", orgId, from, to, branchId],
    queryFn: () => getAttendance(orgId, { from, to, ...(branchId && { branchId }) }),
    enabled: valid,
  });
  const dues = useQuery({ queryKey: ["report-dues", orgId], queryFn: () => getDues(orgId) });
  const retention = useQuery({
    queryKey: ["report-retention", orgId],
    queryFn: () => getRetention(orgId),
  });
  // One refusal (for example a manager limited to one branch) would show four times; show it once.
  const failed = [revenue, attendance, dues, retention].find((q) => q.isError);

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Reports</h1>
        <Field id="r-from" label="From">
          <Input
            id="r-from"
            type="date"
            value={from}
            max={to}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
        </Field>
        <Field id="r-to" label="To">
          <Input
            id="r-to"
            type="date"
            value={to}
            min={from}
            max={today}
            onChange={(e) => e.target.value && setTo(e.target.value)}
          />
        </Field>
      </div>
      {!valid && (
        <ErrorAlert message={`Pick a start before the end, at most ${MAX_DAYS} days apart.`} />
      )}
      {failed ? (
        <ErrorAlert message={messageOf(failed.error)} />
      ) : (
        <>
          <Section title="Money collected" note="Payments taken and refunds, whole gym.">
            {revenue.data ? <Revenue report={revenue.data} /> : <Loading />}
          </Section>
          <Section
            title="Money due"
            note={`Unpaid invoices today, whole gym${dues.data ? ` (${formatDate(dues.data.asOf)})` : ""}.`}
          >
            {dues.data ? <Dues report={dues.data} /> : <Loading />}
          </Section>
          <Section
            title="Busy times"
            note="Check-ins by weekday and hour, on the gym's clock. Darker is busier."
          >
            {attendance.data ? <Attendance report={attendance.data} /> : <Loading />}
          </Section>
          <Section
            title="Members who stay"
            note="Members by the month they first joined, and the share still with a membership in later months."
          >
            {retention.data ? <Retention report={retention.data} /> : <Loading />}
          </Section>
        </>
      )}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{note}</p>
      </div>
      {children}
    </section>
  );
}

const Loading = () => <Skeleton className="h-24 w-full" />;

function Tiles({ tiles }: { tiles: [string, string][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map(([label, value]) => (
        <Card key={label} size="sm">
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums">{value}</div>
            <div className="text-sm text-muted-foreground">{label}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Revenue({ report }: { report: Awaited<ReturnType<typeof getRevenue>> }) {
  const days = everyDay(report.from, report.to, report.byDay);
  const max = Math.max(1, ...days.map((d) => d.collectedPaise));
  return (
    <>
      <Tiles
        tiles={[
          ["Collected", formatPaise(report.collectedPaise)],
          ["Refunded", formatPaise(report.refundedPaise)],
          ["Net", formatPaise(report.netPaise)],
          ...report.byMethod.map((m): [string, string] => [
            METHODS[m.method] ?? m.method,
            formatPaise(m.collectedPaise),
          ]),
        ]}
      />
      <div
        className="flex h-32 items-end gap-px border-b"
        role="img"
        aria-label={`Money collected each day from ${formatDate(report.from)} to ${formatDate(report.to)}`}
      >
        {days.map((d) => (
          <div
            key={d.date}
            className="min-h-px flex-1 bg-primary"
            style={{ height: `${(d.collectedPaise / max) * 100}%` }}
            title={`${formatDate(d.date)}: ${formatPaise(d.collectedPaise)}`}
          />
        ))}
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{formatDate(report.from)}</span>
        <span>{formatDate(report.to)}</span>
      </div>
    </>
  );
}

function Dues({ report }: { report: Awaited<ReturnType<typeof getDues>> }) {
  return (
    <TableCard>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">How late</TableHead>
          <TableHead className="text-right">Invoices</TableHead>
          <TableHead className="pr-4 text-right">Due</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {report.buckets.map((b) => (
          <TableRow key={b.bucket}>
            <TableCell className="pl-4">{DUE_BUCKETS[b.bucket]}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCount(b.invoices)}</TableCell>
            <TableCell className="pr-4 text-right tabular-nums">
              {formatPaise(b.duePaise)}
            </TableCell>
          </TableRow>
        ))}
        <TableRow className="font-medium">
          <TableCell className="pl-4">Total</TableCell>
          <TableCell className="text-right tabular-nums">{formatCount(report.invoices)}</TableCell>
          <TableCell className="pr-4 text-right tabular-nums">
            {formatPaise(report.duePaise)}
          </TableCell>
        </TableRow>
      </TableBody>
    </TableCard>
  );
}

const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

function Attendance({ report }: { report: Awaited<ReturnType<typeof getAttendance>> }) {
  const grid = heatmap(report.heatmap);
  return (
    <>
      <Tiles
        tiles={[
          ["Visits", formatCount(report.visits)],
          ["Members who came", formatCount(report.members)],
        ]}
      />
      {grid.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No visits in these dates.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0.5 text-xs">
            <thead>
              <tr>
                <th />
                {grid.hours.map((h) => (
                  <th key={h} scope="col" className="px-1 font-normal text-muted-foreground">
                    {hourLabel(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.rows.map((row) => (
                <tr key={row.weekday}>
                  <th scope="row" className="pr-2 text-left font-normal">
                    {WEEKDAY_NAMES[row.weekday]}
                  </th>
                  {row.visits.map((v, i) => (
                    <td
                      key={grid.hours[i]}
                      className="h-7 min-w-8 rounded-sm text-center tabular-nums"
                      style={{
                        backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round((v / grid.max) * 100)}%, transparent)`,
                        color: v / grid.max > 0.5 ? "var(--primary-foreground)" : undefined,
                      }}
                    >
                      {v || ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const monthLabel = (ym: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${ym}-01T00:00:00Z`),
  );

function Retention({ report }: { report: Awaited<ReturnType<typeof getRetention>> }) {
  // retained[0] is the joining month itself; the columns are the months after it.
  const later = Math.max(0, ...report.cohorts.map((c) => c.retained.length - 1));
  const months = Array.from({ length: later }, (_, i) => i + 1);
  return (
    <TableCard>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Joined</TableHead>
          <TableHead className="text-right">Members</TableHead>
          {months.map((k) => (
            <TableHead key={k} className="text-right last:pr-4">
              {k} mo
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {report.cohorts.length === 0 ? (
          <EmptyRow columns={2 + later}>No members yet.</EmptyRow>
        ) : (
          report.cohorts.map((c) => (
            <TableRow key={c.month}>
              <TableCell className="pl-4">{monthLabel(c.month)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCount(c.members)}</TableCell>
              {months.map((k) => {
                const kept = c.retained[k];
                return (
                  <TableCell key={k} className="text-right tabular-nums last:pr-4">
                    {kept === undefined ? "" : percent(kept, c.members)}
                  </TableCell>
                );
              })}
            </TableRow>
          ))
        )}
      </TableBody>
    </TableCard>
  );
}
