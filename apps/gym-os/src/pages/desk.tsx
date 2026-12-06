import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleX, Search, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ErrorAlert } from "@/components/error-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, apiWithKey, messageOf, routes } from "@/lib/api";
import { formatDateTime, refusalText } from "@/lib/desk";
import { formatCount } from "@/lib/format";
import { useActionKey, useBusy } from "@/lib/use-busy";
import { useGym, type Gym } from "./gym-layout";
import { AddMemberDialog, memberPath, useDebounced } from "./members";

const deskCheckIn = (key: string, orgId: string, branchId: string, memberId: string) =>
  apiWithKey(key)(routes.deskCheckIn, { params: { orgId, branchId }, body: { memberId } });
type Outcome = { memberId: string; name: string } & Awaited<ReturnType<typeof deskCheckIn>>;

/** The branch the person at the desk stands in: the one picked in the top bar, or the only one. */
export const deskBranchOf = ({ branches, branchId }: Gym) =>
  branchId ?? (branches.length === 1 ? (branches[0]?.id ?? null) : null);

/** Check a member in at the desk with the kiosk's rules, once per key (a double click is one visit). */
export function useCheckIn() {
  const gym = useGym();
  const queryClient = useQueryClient();
  const [key, renewKey] = useActionKey();
  const { busy, error, run } = useBusy();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const branchId = deskBranchOf(gym);

  const checkIn = (member: { id: string; name: string }) => {
    if (!branchId) return;
    void run(async () => {
      const answer = await deskCheckIn(key, gym.org.id, branchId, member.id);
      renewKey();
      setOutcome({ memberId: member.id, name: member.name, ...answer });
      await queryClient.invalidateQueries({ queryKey: ["occupancy", gym.org.id] });
      await queryClient.invalidateQueries({ queryKey: ["member", gym.org.id, member.id] });
    });
  };
  return { branchId, checkIn, busy, error, outcome };
}

export function CheckInOutcome({ outcome, link }: { outcome: Outcome; link: boolean }) {
  const { org } = useGym();
  return outcome.allowed ? (
    <Alert className="border-green-600/40 text-green-700 dark:text-green-400" role="status">
      <CircleCheck />
      <AlertTitle>{outcome.name} is checked in</AlertTitle>
      {outcome.visit && (
        <AlertDescription>
          at {formatDateTime(outcome.visit.checkedInAt, org.timezone)}
        </AlertDescription>
      )}
    </Alert>
  ) : (
    <Alert variant="destructive" role="alert">
      <CircleX />
      <AlertTitle>{outcome.name} cannot come in</AlertTitle>
      <AlertDescription>
        {refusalText(outcome.reason)}
        {link && (
          <Link to={memberPath(org.id, outcome.memberId)} className="underline">
            Open their profile
          </Link>
        )}
      </AlertDescription>
    </Alert>
  );
}

export function DeskPage() {
  const { org, branches } = useGym();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const [adding, setAdding] = useState(false);
  const { branchId, checkIn, busy, error, outcome } = useCheckIn();
  const matches = useQuery({
    queryKey: ["members", org.id, q, "desk"],
    queryFn: () => api(routes.listMembers, { params: { orgId: org.id }, query: { q, limit: 10 } }),
    enabled: q.length >= 2,
  });
  const occupancy = useQuery({
    queryKey: ["occupancy", org.id],
    queryFn: () => api(routes.getOccupancy, { params: { orgId: org.id } }),
    refetchInterval: 60_000,
  });
  const inside = occupancy.data?.branches.find((b) => b.branchId === branchId)?.count;
  const branchName = branches.find((b) => b.id === branchId)?.name;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">
          Front desk{branchName && branches.length > 1 ? ` · ${branchName}` : ""}
        </h1>
        {inside !== undefined && (
          <span className="text-sm text-muted-foreground">{formatCount(inside)} inside now</span>
        )}
        <Button onClick={() => setAdding(true)}>
          <UserPlus /> Walk-in
        </Button>
      </div>

      {!branchId && (
        <Alert>
          <AlertDescription>
            Pick the branch you are at in the top bar to check members in.
          </AlertDescription>
        </Alert>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Find a member"
          placeholder="Name or phone (at least 2 letters)"
          className="h-12 pl-9 text-lg"
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      {error && <ErrorAlert message={error} />}
      {outcome && <CheckInOutcome outcome={outcome} link />}

      {matches.isError && <ErrorAlert message={messageOf(matches.error)} />}
      {q.length >= 2 && matches.data && (
        <Card className="py-0">
          <CardContent className="divide-y px-0">
            {matches.data.items.length === 0 && (
              <p className="p-4 text-muted-foreground">
                No member matches &quot;{q}&quot;. Add them as a walk-in.
              </p>
            )}
            {matches.data.items.map((m) => (
              <div key={m.id} className="flex items-center gap-3 p-3">
                <div className="mr-auto">
                  <Link to={memberPath(org.id, m.id)} className="font-medium hover:underline">
                    {m.name}
                  </Link>
                  <div className="text-sm text-muted-foreground">{m.phone ?? m.email}</div>
                </div>
                <Button disabled={!branchId || busy} onClick={() => checkIn(m)}>
                  Check in
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {adding && (
        <AddMemberDialog
          onClose={() => setAdding(false)}
          onAdded={(id) => void navigate(memberPath(org.id, id))}
        />
      )}
    </div>
  );
}
