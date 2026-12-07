import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useParams } from "react-router";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, apiWithKey, messageOf, routes } from "@/lib/api";
import {
  dueOf,
  formatDate,
  formatDateTime,
  paiseToRupees,
  parseRupees,
  renewalStart,
  todayIn,
} from "@/lib/desk";
import { formatPaise } from "@/lib/format";
import { isManager } from "@/lib/roles";
import { useActionKey, useBusy } from "@/lib/use-busy";
import { CheckInOutcome, useCheckIn } from "./desk";
import { useGym } from "./gym-layout";
import { durationLabel, plansQuery } from "./plans";

const getMember = (orgId: string, memberId: string) =>
  api(routes.getMember, { params: { orgId, memberId } });
const getMemberships = (orgId: string, memberId: string) =>
  api(routes.listMemberships, { params: { orgId, memberId } });
const getInvoices = (orgId: string, memberId: string) =>
  api(routes.listMemberInvoices, { params: { orgId, memberId } });
type Member = Awaited<ReturnType<typeof getMember>>;
type Membership = Awaited<ReturnType<typeof getMemberships>>[number];
type Invoice = Awaited<ReturnType<typeof getInvoices>>[number];
type QueryView<T> = { data?: T | undefined; isError: boolean; error: unknown };

/** Every query about one member shares this prefix, so one invalidation refreshes the whole profile. */
const memberKey = (orgId: string, memberId: string, part?: string) =>
  part ? ["member", orgId, memberId, part] : ["member", orgId, memberId];

const RUNNING = ["active", "trial", "pending", "frozen"];
const STATUS: Record<
  Membership["status"],
  { label: string; variant: "default" | "secondary" | "outline" | "destructive" }
> = {
  active: { label: "Active", variant: "default" },
  trial: { label: "Trial", variant: "secondary" },
  pending: { label: "Starts later", variant: "secondary" },
  frozen: { label: "Frozen", variant: "outline" },
  expired: { label: "Ended", variant: "outline" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};
const invoiceStatus = (invoice: Invoice) => {
  if (invoice.kind === "credit_note") return "Credit note";
  if (invoice.status === "void") return "Cancelled (credited)";
  if (invoice.creditedPaise > 0) return "Paid in part, rest credited";
  return { issued: "Unpaid", partially_paid: "Part paid", paid: "Paid" }[invoice.status];
};

export function MemberPage() {
  const { memberId = "" } = useParams();
  const { org, branches } = useGym();
  const orgId = org.id;
  const member = useQuery({
    queryKey: memberKey(orgId, memberId, "details"),
    queryFn: () => getMember(orgId, memberId),
  });
  const memberships = useQuery({
    queryKey: memberKey(orgId, memberId, "memberships"),
    queryFn: () => getMemberships(orgId, memberId),
  });
  // Invoices and balance in one request, so the header never disagrees with the list.
  const money = useQuery({
    queryKey: memberKey(orgId, memberId, "money"),
    queryFn: async () => {
      const [invoices, { balancePaise }] = await Promise.all([
        getInvoices(orgId, memberId),
        api(routes.getMemberBalance, { params: { orgId, memberId } }),
      ]);
      return { invoices, balancePaise };
    },
    // A new membership's invoice is written a moment later by the worker: look again until it is there.
    refetchInterval: (query) =>
      memberships.data?.some(
        (m) => m.totalPaise > 0 && !query.state.data?.invoices.some((i) => i.membershipId === m.id),
      )
        ? 2000
        : false,
  });
  const { branchId, checkIn, busy, error, outcome } = useCheckIn();
  const [dialog, setDialog] = useState<ReactNode>(null);
  const close = () => setDialog(null);

  if (member.isError) return <ErrorAlert message={messageOf(member.error)} />;
  if (!member.data) return <Skeleton className="h-32 w-full" />;
  const m = member.data;
  const owes = money.data?.balancePaise ?? 0;

  return (
    <div className="grid gap-4">
      <Card>
        <CardContent className="flex flex-wrap items-start gap-4">
          <div className="mr-auto grid gap-1">
            <h1 className="text-2xl font-semibold">{m.name}</h1>
            <p className="text-sm text-muted-foreground">
              {[m.phone, m.email, branches.find((b) => b.id === m.homeBranchId)?.name]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {money.data && (
              <p className={owes > 0 ? "font-medium text-destructive" : "text-sm"}>
                {owes > 0
                  ? `Owes ${formatPaise(owes)}`
                  : owes < 0
                    ? `${formatPaise(-owes)} in credit`
                    : "Nothing owed"}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!branchId || busy} onClick={() => checkIn(m)}>
              Check in
            </Button>
            <Button
              variant="outline"
              disabled={!memberships.data}
              onClick={() =>
                setDialog(
                  <RenewDialog member={m} memberships={memberships.data ?? []} onClose={close} />,
                )
              }
            >
              Add a plan
            </Button>
            <Button
              variant="outline"
              onClick={() => setDialog(<EditMemberDialog member={m} onClose={close} />)}
            >
              Edit details
            </Button>
          </div>
        </CardContent>
      </Card>
      {error && <ErrorAlert message={error} />}
      {outcome && <CheckInOutcome outcome={outcome} link={false} />}

      <Tabs defaultValue="memberships">
        <TabsList>
          <TabsTrigger value="memberships">Memberships</TabsTrigger>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="visits">Visits</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="memberships">
          <MembershipsTab
            query={memberships}
            onFreeze={(ms) =>
              setDialog(<FreezeDialog membership={ms} member={m} onClose={close} />)
            }
            onCancel={(ms) =>
              setDialog(<CancelDialog membership={ms} member={m} onClose={close} />)
            }
          />
        </TabsContent>
        <TabsContent value="invoices">
          <InvoicesTab
            query={{ ...money, data: money.data?.invoices }}
            onPay={(invoice) =>
              setDialog(<PaymentDialog invoice={invoice} member={m} onClose={close} />)
            }
          />
        </TabsContent>
        <TabsContent value="visits">
          <VisitsTab memberId={m.id} />
        </TabsContent>
        <TabsContent value="details">
          <Card>
            <CardContent className="grid gap-2 text-sm">
              <Detail label="Emergency contact">
                {[m.emergencyContactName, m.emergencyContactPhone].filter(Boolean).join(", ") ||
                  "—"}
              </Detail>
              <Detail label="Date of birth">
                {m.dateOfBirth ? formatDate(m.dateOfBirth) : "—"}
              </Detail>
              <Detail label="Notes">{m.notes ?? "—"}</Detail>
              <Detail label="Added">
                {formatDate(todayIn(org.timezone, new Date(m.createdAt)))}
              </Detail>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      {dialog}
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="whitespace-pre-wrap">{children}</span>
    </div>
  );
}

function TableCard({ children }: { children: ReactNode }) {
  return (
    <Card className="py-0">
      <CardContent className="px-0">
        <Table>{children}</Table>
      </CardContent>
    </Card>
  );
}

function EmptyRow({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className="pl-4 text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  );
}

function MembershipsTab({
  query,
  onFreeze,
  onCancel,
}: {
  query: QueryView<Membership[]>;
  onFreeze: (m: Membership) => void;
  onCancel: (m: Membership) => void;
}) {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const { busy, error, run } = useBusy();
  if (query.isError) return <ErrorAlert message={messageOf(query.error)} />;

  const unfreeze = (m: Membership) =>
    void run(async () => {
      await api(routes.unfreezeMembership, { params: { orgId: org.id, membershipId: m.id } });
      await queryClient.invalidateQueries({ queryKey: memberKey(org.id, m.memberId) });
    });

  return (
    <div className="grid gap-3">
      {error && <ErrorAlert message={error} />}
      <TableCard>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Plan</TableHead>
            <TableHead>Dates</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="pr-4" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {!query.data ? (
            <EmptyRow columns={5}>Loading…</EmptyRow>
          ) : query.data.length === 0 ? (
            <EmptyRow columns={5}>No memberships yet. Use &quot;Add a plan&quot;.</EmptyRow>
          ) : (
            query.data.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="pl-4 font-medium">{m.planName}</TableCell>
                <TableCell>
                  {formatDate(m.startDate)} to {formatDate(m.endDate)}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS[m.status].variant}>{STATUS[m.status].label}</Badge>
                  {m.maxFreezes > 0 && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      {m.freezesUsed}/{m.maxFreezes} freezes used
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatPaise(m.totalPaise)}
                </TableCell>
                <TableCell className="pr-4 text-right whitespace-nowrap">
                  {m.status === "active" && m.freezesUsed < m.maxFreezes && (
                    <Button variant="ghost" size="sm" onClick={() => onFreeze(m)}>
                      Freeze
                    </Button>
                  )}
                  {m.status === "frozen" && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => unfreeze(m)}>
                      Unfreeze
                    </Button>
                  )}
                  {isManager(org.myRole) && RUNNING.includes(m.status) && (
                    <Button variant="ghost" size="sm" onClick={() => onCancel(m)}>
                      Cancel
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TableCard>
    </div>
  );
}

function InvoicesTab({
  query,
  onPay,
}: {
  query: QueryView<Invoice[]>;
  onPay: (invoice: Invoice) => void;
}) {
  const { org } = useGym();
  if (query.isError) return <ErrorAlert message={messageOf(query.error)} />;
  return (
    <TableCard>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Number</TableHead>
          <TableHead>Date</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="text-right">Due</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-4" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {!query.data ? (
          <EmptyRow columns={6}>Loading…</EmptyRow>
        ) : query.data.length === 0 ? (
          <EmptyRow columns={6}>No invoices yet.</EmptyRow>
        ) : (
          query.data.map((invoice) => {
            const due = dueOf(invoice);
            return (
              <TableRow key={invoice.id}>
                <TableCell className="pl-4 font-medium">{invoice.number}</TableCell>
                <TableCell>{formatDate(invoice.issueDate)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatPaise(invoice.totalPaise)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {due > 0 ? formatPaise(due) : "—"}
                </TableCell>
                <TableCell>{invoiceStatus(invoice)}</TableCell>
                <TableCell className="pr-4 text-right whitespace-nowrap">
                  {due > 0 && (
                    <Button size="sm" onClick={() => onPay(invoice)}>
                      Take payment
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" asChild>
                    <a
                      href={`/api/v1/orgs/${org.id}/invoices/${invoice.id}/pdf`}
                      target="_blank"
                      rel="noopener"
                    >
                      <FileText /> PDF
                    </a>
                  </Button>
                </TableCell>
              </TableRow>
            );
          })
        )}
      </TableBody>
    </TableCard>
  );
}

function VisitsTab({ memberId }: { memberId: string }) {
  const { org, branches } = useGym();
  const visits = useQuery({
    queryKey: memberKey(org.id, memberId, "visits"),
    queryFn: () => api(routes.listMemberCheckIns, { params: { orgId: org.id, memberId } }),
  });
  if (visits.isError) return <ErrorAlert message={messageOf(visits.error)} />;
  return (
    <TableCard>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">In</TableHead>
          <TableHead>Out</TableHead>
          <TableHead>Branch</TableHead>
          <TableHead className="pr-4">How</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {!visits.data ? (
          <EmptyRow columns={4}>Loading…</EmptyRow>
        ) : visits.data.length === 0 ? (
          <EmptyRow columns={4}>No visits yet.</EmptyRow>
        ) : (
          visits.data.map((v) => (
            <TableRow key={v.id}>
              <TableCell className="pl-4">{formatDateTime(v.checkedInAt, org.timezone)}</TableCell>
              <TableCell>
                {v.checkedOutAt ? formatDateTime(v.checkedOutAt, org.timezone) : "—"}
              </TableCell>
              <TableCell>{branches.find((b) => b.id === v.branchId)?.name ?? ""}</TableCell>
              <TableCell className="pr-4">
                {v.method === "qr" ? "Pass (QR)" : "Front desk"}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </TableCard>
  );
}

/** A dialog with a form: title, fields, error, Cancel and a submit button. */
function FormDialog({
  title,
  description,
  submit,
  busy,
  error,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  submit: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {children}
          {error && <ErrorAlert message={error} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Run an action, refresh the member's profile and the member list, close the dialog. */
function useMemberAction(member: Member, onClose: () => void) {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const busy = useBusy();
  const act = (work: () => Promise<unknown>) =>
    void busy.run(async () => {
      await work();
      await queryClient.invalidateQueries({ queryKey: memberKey(org.id, member.id) });
      await queryClient.invalidateQueries({ queryKey: ["members", org.id] });
      onClose();
    });
  return { ...busy, act };
}

function PaymentDialog({
  invoice,
  member,
  onClose,
}: {
  invoice: Invoice;
  member: Member;
  onClose: () => void;
}) {
  const { org } = useGym();
  const due = dueOf(invoice);
  const [method, setMethod] = useState<"cash" | "upi_qr" | "card_terminal">("cash");
  const [amount, setAmount] = useState(paiseToRupees(due));
  const [reference, setReference] = useState("");
  // One key for this dialog: a retry after a lost answer is the same payment, never a second one.
  const [key] = useActionKey();
  const { busy, error, setError, act } = useMemberAction(member, onClose);

  const pay = () => {
    const amountPaise = parseRupees(amount);
    if (amountPaise === null || amountPaise === 0) {
      setError("Enter the amount received in rupees, for example 2360.");
      return;
    }
    if (amountPaise > due) {
      setError(`That is more than what is due (${formatPaise(due)}).`);
      return;
    }
    act(() =>
      apiWithKey(key)(routes.recordPayment, {
        params: { orgId: org.id, invoiceId: invoice.id },
        body: { method, amountPaise, ...(reference.trim() && { reference: reference.trim() }) },
      }),
    );
  };

  return (
    <FormDialog
      title={`Payment for ${invoice.number}`}
      description={`${member.name} owes ${formatPaise(due)} on this invoice.`}
      submit="Record payment"
      busy={busy}
      error={error}
      onSubmit={pay}
      onClose={onClose}
    >
      <Field id="pay-method" label="Paid by">
        <Select
          value={method}
          onValueChange={(v) => setMethod(v === "upi_qr" || v === "card_terminal" ? v : "cash")}
        >
          <SelectTrigger id="pay-method" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="cash">Cash</SelectItem>
            <SelectItem value="upi_qr">UPI to the gym&apos;s QR</SelectItem>
            <SelectItem value="card_terminal">Card machine</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field id="pay-amount" label="Amount (₹)" hint="Less than the full amount is a part payment.">
        <Input
          id="pay-amount"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Field>
      {method !== "cash" && (
        <Field
          id="pay-ref"
          label="Reference (optional)"
          hint="UPI transaction ID or card slip number."
        >
          <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      )}
    </FormDialog>
  );
}

function RenewDialog({
  member,
  memberships,
  onClose,
}: {
  member: Member;
  memberships: Membership[];
  onClose: () => void;
}) {
  const { org } = useGym();
  const plans = useQuery(plansQuery(org.id));
  const today = todayIn(org.timezone);
  const [planId, setPlanId] = useState(memberships[0]?.planId ?? "");
  const [startDate, setStartDate] = useState(() => renewalStart(memberships, today));
  const [key] = useActionKey();
  const { busy, error, act } = useMemberAction(member, onClose);
  const chosen = plans.data?.find((p) => p.id === planId);

  return (
    <FormDialog
      title={memberships.length ? "Renew or add a plan" : "Sign up to a plan"}
      description="The invoice appears under Invoices, where you can take the payment."
      submit="Add plan"
      busy={busy || !chosen}
      error={error}
      onSubmit={() =>
        act(() =>
          apiWithKey(key)(routes.enrolMember, {
            params: { orgId: org.id, memberId: member.id },
            body: { planId, startDate },
          }),
        )
      }
      onClose={onClose}
    >
      <Field id="renew-plan" label="Plan">
        <Select value={chosen ? planId : ""} onValueChange={setPlanId}>
          <SelectTrigger id="renew-plan" className="w-full">
            <SelectValue placeholder="Pick a plan" />
          </SelectTrigger>
          <SelectContent>
            {plans.data?.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name} · {durationLabel(p)} ·{" "}
                {/* The joining fee is only on a member's first plan, and it is in totalPaise. */}
                {memberships.length
                  ? `${formatPaise(p.pricePaise)} + ${p.gstRateBps / 100}% GST`
                  : formatPaise(p.totalPaise)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field
        id="renew-start"
        label="Starts on"
        hint="Set to the day after their current plan ends, so no days are lost."
      >
        <Input
          id="renew-start"
          type="date"
          required
          min={today}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function FreezeDialog({
  membership,
  member,
  onClose,
}: {
  membership: Membership;
  member: Member;
  onClose: () => void;
}) {
  const { org } = useGym();
  const [days, setDays] = useState("7");
  const [reason, setReason] = useState("");
  const { busy, error, act } = useMemberAction(member, onClose);
  return (
    <FormDialog
      title={`Freeze ${membership.planName}`}
      description="The membership pauses from today, and its end date moves later by the same number of days."
      submit="Freeze"
      busy={busy}
      error={error}
      onSubmit={() =>
        act(() =>
          api(routes.freezeMembership, {
            params: { orgId: org.id, membershipId: membership.id },
            body: { days: Number(days), ...(reason.trim() && { reason: reason.trim() }) },
          }),
        )
      }
      onClose={onClose}
    >
      <Field id="freeze-days" label="Days">
        <Input
          id="freeze-days"
          type="number"
          min={1}
          max={180}
          required
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </Field>
      <Field id="freeze-reason" label="Reason (optional)">
        <Input id="freeze-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

function CancelDialog({
  membership,
  member,
  onClose,
}: {
  membership: Membership;
  member: Member;
  onClose: () => void;
}) {
  const { org } = useGym();
  const [reason, setReason] = useState("");
  const { busy, error, act } = useMemberAction(member, onClose);
  return (
    <FormDialog
      title={`Cancel ${membership.planName}?`}
      description="This cannot be undone. Whatever is still unpaid on its invoice is taken off with a credit note; money already paid stays paid (refunds are a separate step)."
      submit="Cancel membership"
      busy={busy}
      error={error}
      onSubmit={() =>
        act(() =>
          api(routes.cancelMembership, {
            params: { orgId: org.id, membershipId: membership.id },
            body: { reason },
          }),
        )
      }
      onClose={onClose}
    >
      <Field id="cancel-reason" label="Reason">
        <Input
          id="cancel-reason"
          required
          minLength={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function EditMemberDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { org, branches } = useGym();
  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone ?? "");
  const [email, setEmail] = useState(member.email ?? "");
  const [homeBranchId, setHomeBranchId] = useState(member.homeBranchId);
  const [contactName, setContactName] = useState(member.emergencyContactName ?? "");
  const [contactPhone, setContactPhone] = useState(member.emergencyContactPhone ?? "");
  const [notes, setNotes] = useState(member.notes ?? "");
  const { busy, error, act } = useMemberAction(member, onClose);

  // shortcut: empty fields are left out, so a field cannot be cleared here; add a "clear" when asked.
  const save = () =>
    act(() =>
      api(routes.updateMember, {
        params: { orgId: org.id, memberId: member.id },
        body: {
          name,
          homeBranchId,
          ...(phone.trim() && { phone: phone.trim() }),
          ...(email.trim() && { email: email.trim() }),
          ...(contactName.trim() && { emergencyContactName: contactName.trim() }),
          ...(contactPhone.trim() && { emergencyContactPhone: contactPhone.trim() }),
          ...(notes.trim() && { notes: notes.trim() }),
        },
      }),
    );

  return (
    <FormDialog
      title="Edit details"
      submit="Save"
      busy={busy}
      error={error}
      onSubmit={save}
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
      {branches.length > 1 && (
        <Field id="e-branch" label="Home branch">
          <Select value={homeBranchId} onValueChange={setHomeBranchId}>
            <SelectTrigger id="e-branch" className="w-full">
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
      <div className="grid grid-cols-2 gap-3">
        <Field id="e-cname" label="Emergency contact">
          <Input
            id="e-cname"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
          />
        </Field>
        <Field id="e-cphone" label="Their phone">
          <Input
            id="e-cphone"
            type="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
          />
        </Field>
      </div>
      <Field id="e-notes" label="Notes">
        <Textarea id="e-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
    </FormDialog>
  );
}
