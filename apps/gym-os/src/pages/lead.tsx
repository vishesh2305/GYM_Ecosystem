import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
import { FormDialog } from "@/components/form-dialog";
import { EmptyRow, TableCard } from "@/components/table-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf, routes } from "@/lib/api";
import { formatDateTime } from "@/lib/desk";
import { SOURCES, STAGES, gymTimeToIso, isoToGymTime, type Stage } from "@/lib/leads";
import { isManager } from "@/lib/roles";
import { useBusy } from "@/lib/use-busy";
import { useGym } from "./gym-layout";
import { StageBadge } from "./leads";
import { Detail } from "./member";
import { memberPath } from "./members";

type Lead = Awaited<ReturnType<typeof getLead>>;
type Staff = Awaited<ReturnType<typeof listStaff>>[number];
const getLead = (orgId: string, leadId: string) =>
  api(routes.getLead, { params: { orgId, leadId } });
const listStaff = (orgId: string) => api(routes.listStaff, { params: { orgId } });
const DAY_MS = 24 * 3600 * 1000;

/** Run a change to a lead, then refresh the lead, the lead list and the follow-ups. */
function useLeadAction(onDone?: () => void) {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const busy = useBusy();
  const run = (work: () => Promise<unknown>) =>
    void busy.run(async () => {
      await work();
      await Promise.all(
        ["lead", "leads", "lead-tasks"].map((k) =>
          queryClient.invalidateQueries({ queryKey: [k, org.id] }),
        ),
      );
      onDone?.();
    });
  return { ...busy, run };
}

export function LeadPage() {
  const { leadId = "" } = useParams();
  const { org, branches } = useGym();
  const lead = useQuery({
    queryKey: ["lead", org.id, leadId],
    queryFn: () => getLead(org.id, leadId),
  });
  // Only owners and managers may list the staff; others just do not see who looks after a lead.
  const staff = useQuery({
    queryKey: ["staff", org.id],
    queryFn: () => listStaff(org.id),
    enabled: isManager(org.myRole),
  });
  const action = useLeadAction();
  const [dialog, setDialog] = useState<ReactNode>(null);
  const close = () => setDialog(null);
  const [now] = useState(() => Date.now());

  if (lead.isError) return <ErrorAlert message={messageOf(lead.error)} />;
  if (!lead.data) return <Skeleton className="h-32 w-full" />;
  const l = lead.data;
  const open = l.stage !== "won";
  const assigned = staff.data?.find((s) => s.id === l.assignedTo);
  const params = { orgId: org.id, leadId: l.id };
  const changeStage = (stage: Exclude<Stage, "won">) =>
    stage === "lost"
      ? setDialog(<LostDialog lead={l} onClose={close} />)
      : action.run(() => api(routes.updateLead, { params, body: { stage } }));

  return (
    <div className="grid gap-4">
      <Link
        to={`/g/${org.id}/leads`}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="size-4" /> Leads
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{l.name}</h1>
        <StageBadge stage={l.stage} />
        <div className="ml-auto flex flex-wrap gap-2">
          {open ? (
            <>
              <Select
                value={l.stage}
                onValueChange={(v) => changeStage(v as Exclude<Stage, "won">)}
              >
                <SelectTrigger aria-label="Move to stage" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(STAGES)
                    .filter(([value]) => value !== "won")
                    .map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                onClick={() =>
                  setDialog(<EditLeadDialog lead={l} staff={staff.data} onClose={close} />)
                }
              >
                Edit
              </Button>
              <Button
                variant="outline"
                onClick={() => setDialog(<TrialDialog lead={l} onClose={close} />)}
              >
                Book trial
              </Button>
              <Button onClick={() => setDialog(<JoinDialog lead={l} onClose={close} />)}>
                Joined
              </Button>
            </>
          ) : (
            l.memberId && (
              <Button asChild>
                <Link to={memberPath(org.id, l.memberId)}>Open member</Link>
              </Button>
            )
          )}
        </div>
      </div>
      {action.error && <ErrorAlert message={action.error} />}

      <Card>
        <CardContent className="grid gap-2 text-sm">
          <Detail label="Phone">{l.phone ?? "—"}</Detail>
          <Detail label="Email">{l.email ?? "—"}</Detail>
          <Detail label="How they found us">{SOURCES[l.source]}</Detail>
          {branches.length > 1 && (
            <Detail label="Branch">{branches.find((b) => b.id === l.branchId)?.name}</Detail>
          )}
          <Detail label="Looking for">{l.interest ?? "—"}</Detail>
          <Detail label="Trial">{l.trialAt ? formatDateTime(l.trialAt, org.timezone) : "—"}</Detail>
          {assigned && <Detail label="Looked after by">{assigned.name ?? assigned.email}</Detail>}
          {l.stage === "lost" && <Detail label="Lost because">{l.lostReason}</Detail>}
        </CardContent>
      </Card>

      <section className="grid gap-3">
        <div className="flex items-center gap-3">
          <h2 className="mr-auto text-lg font-semibold">Follow-ups</h2>
          <Button
            variant="outline"
            onClick={() => setDialog(<TaskDialog lead={l} onClose={close} />)}
          >
            Add follow-up
          </Button>
        </div>
        <TableCard>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Due</TableHead>
              <TableHead>What</TableHead>
              <TableHead className="pr-4 text-right">Done</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {l.tasks.length === 0 ? (
              <EmptyRow columns={3}>No follow-ups.</EmptyRow>
            ) : (
              l.tasks.map((t) => (
                <TableRow key={t.id}>
                  <TableCell
                    className={`pl-4 ${!t.doneAt && Date.parse(t.dueAt) < now ? "font-medium text-destructive" : ""}`}
                  >
                    {formatDateTime(t.dueAt, org.timezone)}
                  </TableCell>
                  <TableCell className="whitespace-normal">{t.title}</TableCell>
                  <TableCell className="pr-4 text-right">
                    {t.doneAt ? (
                      formatDateTime(t.doneAt, org.timezone)
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={action.busy}
                        onClick={() =>
                          action.run(() =>
                            api(routes.completeLeadTask, {
                              params: { orgId: org.id, taskId: t.id },
                            }),
                          )
                        }
                      >
                        Done
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </TableCard>
      </section>
      {dialog}
    </div>
  );
}

function EditLeadDialog({
  lead,
  staff,
  onClose,
}: {
  lead: Lead;
  staff: Staff[] | undefined;
  onClose: () => void;
}) {
  const { org } = useGym();
  const [name, setName] = useState(lead.name);
  const [phone, setPhone] = useState(lead.phone ?? "");
  const [email, setEmail] = useState(lead.email ?? "");
  const [interest, setInterest] = useState(lead.interest ?? "");
  const [assignedTo, setAssignedTo] = useState(lead.assignedTo ?? "");
  const { busy, error, run } = useLeadAction(onClose);
  const active = staff?.filter((s) => s.status === "active" || s.id === lead.assignedTo);
  return (
    <FormDialog
      title={`Edit ${lead.name}`}
      submit="Save"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(() =>
          // shortcut: empty optional fields are left out, so they cannot be cleared here; add a "clear" when asked.
          api(routes.updateLead, {
            params: { orgId: org.id, leadId: lead.id },
            body: {
              name,
              ...(phone.trim() && { phone: phone.trim() }),
              ...(email.trim() && { email: email.trim() }),
              ...(interest.trim() && { interest: interest.trim() }),
              ...(assignedTo && { assignedTo }),
            },
          }),
        )
      }
      onClose={onClose}
    >
      <Field id="e-name" label="Name">
        <Input id="e-name" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="e-phone" label="Phone">
          <Input id="e-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field id="e-email" label="Email">
          <Input
            id="e-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
      </div>
      <Field id="e-interest" label="Looking for">
        <Textarea
          id="e-interest"
          maxLength={500}
          value={interest}
          onChange={(e) => setInterest(e.target.value)}
        />
      </Field>
      {active && (
        <Field id="e-assigned" label="Looked after by">
          <Select value={assignedTo} onValueChange={setAssignedTo}>
            <SelectTrigger id="e-assigned" className="w-full">
              <SelectValue placeholder="Nobody" />
            </SelectTrigger>
            <SelectContent>
              {active.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name ?? s.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </FormDialog>
  );
}

function LostDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { org } = useGym();
  const [reason, setReason] = useState("");
  const { busy, error, run } = useLeadAction(onClose);
  return (
    <FormDialog
      title={`${lead.name} is not joining`}
      submit="Mark as lost"
      busy={busy}
      error={error}
      onSubmit={() =>
        run(() =>
          api(routes.updateLead, {
            params: { orgId: org.id, leadId: lead.id },
            body: { stage: "lost", lostReason: reason },
          }),
        )
      }
      onClose={onClose}
    >
      <Field id="lost-reason" label="Why" hint="For example price, too far, joined another gym.">
        <Input
          id="lost-reason"
          required
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function TrialDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { org } = useGym();
  const [at, setAt] = useState(() =>
    lead.trialAt ? isoToGymTime(lead.trialAt, org.timezone) : "",
  );
  const { busy, error, setError, run } = useLeadAction(onClose);
  return (
    <FormDialog
      title={`Book a trial for ${lead.name}`}
      description="A follow-up for the day after the trial is added for whoever looks after this lead."
      submit="Book trial"
      busy={busy}
      error={error}
      onSubmit={() => {
        const startsAt = gymTimeToIso(at, org.timezone);
        if (!startsAt) return setError("Pick a date and time.");
        run(() =>
          api(routes.bookLeadTrial, {
            params: { orgId: org.id, leadId: lead.id },
            body: { startsAt },
          }),
        );
      }}
      onClose={onClose}
    >
      <Field id="trial-at" label="When">
        <Input
          id="trial-at"
          type="datetime-local"
          required
          value={at}
          onChange={(e) => setAt(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function TaskDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { org } = useGym();
  const [title, setTitle] = useState(`Call ${lead.name}`);
  const [due, setDue] = useState(() =>
    isoToGymTime(new Date(Date.now() + DAY_MS).toISOString(), org.timezone),
  );
  const { busy, error, setError, run } = useLeadAction(onClose);
  return (
    <FormDialog
      title="Add a follow-up"
      submit="Add"
      busy={busy}
      error={error}
      onSubmit={() => {
        const dueAt = gymTimeToIso(due, org.timezone);
        if (!dueAt) return setError("Pick a date and time.");
        run(() =>
          api(routes.createLeadTask, {
            params: { orgId: org.id, leadId: lead.id },
            body: { title, dueAt },
          }),
        );
      }}
      onClose={onClose}
    >
      <Field id="task-title" label="What">
        <Input
          id="task-title"
          required
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <Field id="task-due" label="When">
        <Input
          id="task-due"
          type="datetime-local"
          required
          value={due}
          onChange={(e) => setDue(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function JoinDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { org } = useGym();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { busy, error, run } = useBusy();
  return (
    <FormDialog
      title={`${lead.name} is joining`}
      description="They become a member (or are linked to the member with the same phone number). Then sign them up to a plan on their member page."
      submit="Make member"
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(async () => {
          const won = await api(routes.convertLead, {
            params: { orgId: org.id, leadId: lead.id },
          });
          await Promise.all(
            ["lead", "leads", "members"].map((k) =>
              queryClient.invalidateQueries({ queryKey: [k, org.id] }),
            ),
          );
          if (won.memberId) void navigate(memberPath(org.id, won.memberId));
        })
      }
      onClose={onClose}
    >
      {null}
    </FormDialog>
  );
}
