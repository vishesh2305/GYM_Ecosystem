import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
import { FormDialog } from "@/components/form-dialog";
import { EmptyRow, TableCard } from "@/components/table-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf, routes } from "@/lib/api";
import { formatDate, formatDateTime, todayIn } from "@/lib/desk";
import { SOURCES, STAGES, type Source, type Stage } from "@/lib/leads";
import { useBusy } from "@/lib/use-busy";
import { useGym } from "./gym-layout";
import { useDebounced } from "./members";

export const leadPath = (orgId: string, leadId: string) => `/g/${orgId}/leads/${leadId}`;
const ALL = "all";

/** A small coloured label for a lead's stage. */
export function StageBadge({ stage }: { stage: Stage }) {
  const variant = stage === "won" ? "default" : stage === "lost" ? "destructive" : "secondary";
  return <Badge variant={variant}>{STAGES[stage]}</Badge>;
}

export function LeadsPage() {
  const { org, branchId } = useGym();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const [stage, setStage] = useState<Stage | typeof ALL>(ALL);
  const [adding, setAdding] = useState(false);
  const leads = useQuery({
    queryKey: ["leads", org.id, q, stage, branchId],
    queryFn: () =>
      api(routes.listLeads, {
        params: { orgId: org.id },
        query: {
          ...(q && { q }),
          ...(stage !== ALL && { stage }),
          ...(branchId && { branchId }),
        },
      }),
  });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Leads</h1>
        <Button onClick={() => setAdding(true)}>
          <Plus /> Add lead
        </Button>
      </div>
      <FollowUps />
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">All leads</h2>
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search leads"
              placeholder="Search by name or phone"
              className="pl-9"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <Select value={stage} onValueChange={(v) => setStage(v as Stage | typeof ALL)}>
            <SelectTrigger aria-label="Stage" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Every stage</SelectItem>
              {Object.entries(STAGES).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {leads.isError ? (
          <ErrorAlert message={messageOf(leads.error)} />
        ) : (
          <TableCard>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead className="hidden md:table-cell">Source</TableHead>
                <TableHead className="hidden pr-4 md:table-cell">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!leads.data ? (
                <EmptyRow columns={5}>Loading…</EmptyRow>
              ) : leads.data.length === 0 ? (
                <EmptyRow columns={5}>
                  {q || stage !== ALL ? "No lead matches." : "No leads yet."}
                </EmptyRow>
              ) : (
                leads.data.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="pl-4 font-medium">
                      <Link to={leadPath(org.id, l.id)} className="hover:underline">
                        {l.name}
                      </Link>
                    </TableCell>
                    <TableCell>{l.phone ?? l.email}</TableCell>
                    <TableCell>
                      <StageBadge stage={l.stage} />
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{SOURCES[l.source]}</TableCell>
                    <TableCell className="hidden pr-4 md:table-cell">
                      {formatDate(todayIn(org.timezone, new Date(l.createdAt)))}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </TableCard>
        )}
      </section>
      {adding && <AddLeadDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Open follow-ups, soonest first; overdue ones in red. */
function FollowUps() {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const [mine, setMine] = useState(true);
  const tasks = useQuery({
    queryKey: ["lead-tasks", org.id, mine],
    queryFn: () =>
      api(routes.listLeadTasks, { params: { orgId: org.id }, query: mine ? { mine: "true" } : {} }),
  });
  const { busy, error, run } = useBusy();
  const [now] = useState(() => Date.now());
  const done = (taskId: string) =>
    void run(async () => {
      await api(routes.completeLeadTask, { params: { orgId: org.id, taskId } });
      await queryClient.invalidateQueries({ queryKey: ["lead-tasks", org.id] });
      await queryClient.invalidateQueries({ queryKey: ["lead", org.id] });
    });

  return (
    <section className="grid gap-3">
      <div className="flex items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">Follow-ups</h2>
        <div className="flex items-center gap-2">
          <Checkbox id="mine" checked={mine} onCheckedChange={(v) => setMine(v === true)} />
          <Label htmlFor="mine">Only mine</Label>
        </div>
      </div>
      {(error || tasks.isError) && <ErrorAlert message={error ?? messageOf(tasks.error)} />}
      <TableCard>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Due</TableHead>
            <TableHead>Lead</TableHead>
            <TableHead>What</TableHead>
            <TableHead className="pr-4" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {!tasks.data ? (
            <EmptyRow columns={4}>Loading…</EmptyRow>
          ) : tasks.data.length === 0 ? (
            <EmptyRow columns={4}>Nothing to follow up.</EmptyRow>
          ) : (
            tasks.data.map((t) => (
              <TableRow key={t.id}>
                <TableCell
                  className={`pl-4 ${Date.parse(t.dueAt) < now ? "font-medium text-destructive" : ""}`}
                >
                  {formatDateTime(t.dueAt, org.timezone)}
                </TableCell>
                <TableCell>
                  <Link to={leadPath(org.id, t.leadId)} className="hover:underline">
                    {t.leadName}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-normal">{t.title}</TableCell>
                <TableCell className="pr-4 text-right">
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => done(t.id)}>
                    Done
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TableCard>
    </section>
  );
}

function AddLeadDialog({ onClose }: { onClose: () => void }) {
  const { org, branches, branchId: picked } = useGym();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [source, setSource] = useState<Source>("walk_in");
  const [branchId, setBranchId] = useState(picked ?? branches[0]?.id ?? "");
  const [interest, setInterest] = useState("");
  const { busy, error, setError, run } = useBusy();

  const save = () => {
    if (!phone.trim() && !email.trim()) return setError("Give a phone number or an email.");
    void run(async () => {
      const lead = await api(routes.createLead, {
        params: { orgId: org.id },
        body: {
          name,
          branchId,
          source,
          ...(phone.trim() && { phone: phone.trim() }),
          ...(email.trim() && { email: email.trim() }),
          ...(interest.trim() && { interest: interest.trim() }),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["leads", org.id] });
      void navigate(leadPath(org.id, lead.id));
    });
  };

  return (
    <FormDialog
      title="Add a lead"
      description="Someone who asked about joining. On their page you book a trial and plan follow-ups."
      submit="Add lead"
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
    >
      <Field id="l-name" label="Name">
        <Input id="l-name" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="l-phone" label="Phone">
          <Input id="l-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field id="l-email" label="Email">
          <Input
            id="l-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field id="l-source" label="How they found us">
          <Select value={source} onValueChange={(v) => setSource(v as Source)}>
            <SelectTrigger id="l-source" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(SOURCES).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {branches.length > 1 && (
          <Field id="l-branch" label="Branch">
            <Select value={branchId} onValueChange={setBranchId}>
              <SelectTrigger id="l-branch" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>
      <Field id="l-interest" label="Looking for" hint="For example weight loss, morning batch.">
        <Textarea
          id="l-interest"
          maxLength={500}
          value={interest}
          onChange={(e) => setInterest(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}
