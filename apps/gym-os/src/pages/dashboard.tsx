import { useQuery } from "@tanstack/react-query";
import { ErrorAlert } from "@/components/error-alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, messageOf, routes } from "@/lib/api";
import { formatCount, formatPaise } from "@/lib/format";
import { seesReports } from "@/lib/roles";
import { useGym } from "./gym-layout";

/** How often the "inside now" count refreshes while the page is open. */
const OCCUPANCY_REFRESH_MS = 60_000;

export function DashboardPage() {
  const { org } = useGym();
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <InsideNow />
      {seesReports(org.myRole) && <Summary />}
    </div>
  );
}

function InsideNow() {
  const { org, branchId } = useGym();
  const occupancy = useQuery({
    queryKey: ["occupancy", org.id],
    queryFn: () => api(routes.getOccupancy, { params: { orgId: org.id } }),
    refetchInterval: OCCUPANCY_REFRESH_MS,
  });
  const shown = occupancy.data?.branches.filter((b) => !branchId || b.branchId === branchId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Inside now</CardTitle>
        <CardDescription>Members checked in and not yet out.</CardDescription>
      </CardHeader>
      <CardContent>
        {occupancy.isError ? (
          <ErrorAlert message={messageOf(occupancy.error)} />
        ) : !shown ? (
          <Skeleton className="h-10 w-24" />
        ) : (
          <ul className="flex flex-wrap gap-8">
            {shown.map((b) => (
              <li key={b.branchId}>
                <div className="text-3xl font-semibold tabular-nums">{formatCount(b.count)}</div>
                <div className="text-sm text-muted-foreground">{b.name}</div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Summary() {
  const { org } = useGym();
  const summary = useQuery({
    queryKey: ["summary", org.id],
    queryFn: () => api(routes.summaryReport, { params: { orgId: org.id } }),
  });

  if (summary.isError) return <ErrorAlert message={messageOf(summary.error)} />;
  const s = summary.data;
  const tiles: [string, string | undefined][] = [
    ["Active members", s && formatCount(s.activeMembers)],
    ["Visits today", s && formatCount(s.visitsToday)],
    ["Renewals due in 7 days", s && formatCount(s.renewalsDue7Days)],
    ["Money due", s && formatPaise(s.duePaise)],
    ["New members this month", s && formatCount(s.newMembersThisMonth)],
    ["Open leads", s && formatCount(s.openLeads)],
    ["Frozen memberships", s && formatCount(s.frozenMembers)],
  ];

  return (
    <section className="grid gap-3" aria-label="Whole gym today">
      <h2 className="text-sm font-medium text-muted-foreground">
        Whole gym, all branches{s && ` (as of ${s.asOf})`}
      </h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([label, value]) => (
          <Card key={label} size="sm">
            <CardContent>
              {value === undefined ? (
                <Skeleton className="h-8 w-16" />
              ) : (
                <div className="text-2xl font-semibold tabular-nums">{value}</div>
              )}
              <div className="text-sm text-muted-foreground">{label}</div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
