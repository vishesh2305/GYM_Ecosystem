import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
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
import { api, apiWithKey, messageOf, routes } from "@/lib/api";
import { formatDate, todayIn } from "@/lib/desk";
import { formatPaise } from "@/lib/format";
import { useActionKey, useBusy } from "@/lib/use-busy";
import { useGym } from "./gym-layout";
import { durationLabel, plansQuery } from "./plans";

/** The value, once it has stopped changing for `ms`: one search per pause in typing, not per key. */
export function useDebounced<T>(value: T, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export const memberPath = (orgId: string, memberId: string) => `/g/${orgId}/members/${memberId}`;

export function MembersPage() {
  const { org, branches, branchId } = useGym();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const [adding, setAdding] = useState(false);
  const members = useInfiniteQuery({
    queryKey: ["members", org.id, q, branchId],
    queryFn: ({ pageParam }) =>
      api(routes.listMembers, {
        params: { orgId: org.id },
        query: {
          limit: 50,
          ...(q && { q }),
          ...(branchId && { branchId }),
          ...(pageParam && { after: pageParam }),
        },
      }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = members.data?.pages.flatMap((page) => page.items) ?? [];
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? "";

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Members</h1>
        <Button onClick={() => setAdding(true)}>
          <Plus /> Add member
        </Button>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Search members"
          placeholder="Search by name or phone"
          className="pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      {members.isError ? (
        <ErrorAlert message={messageOf(members.error)} />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Name</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead className="hidden md:table-cell">Email</TableHead>
                  <TableHead className="hidden sm:table-cell">Home branch</TableHead>
                  <TableHead className="hidden pr-4 md:table-cell">Added</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.isPending ? (
                  <TableRow>
                    <TableCell colSpan={5} className="pl-4">
                      <Skeleton className="h-6 w-48" />
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="pl-4 text-muted-foreground">
                      {q ? `No member matches "${q}".` : "No members yet."}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="pl-4 font-medium">
                        <Link to={memberPath(org.id, m.id)} className="hover:underline">
                          {m.name}
                        </Link>
                      </TableCell>
                      <TableCell>{m.phone}</TableCell>
                      <TableCell className="hidden md:table-cell">{m.email}</TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {branchName(m.homeBranchId)}
                      </TableCell>
                      <TableCell className="hidden pr-4 md:table-cell">
                        {formatDate(todayIn(org.timezone, new Date(m.createdAt)))}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      {members.hasNextPage && (
        <Button
          variant="outline"
          disabled={members.isFetchingNextPage}
          onClick={() => void members.fetchNextPage()}
        >
          Show more
        </Button>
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

/** A walk-in joins: their details, and optionally a plan from today or a later date. */
export function AddMemberDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (memberId: string) => void;
}) {
  const { org, branches, branchId } = useGym();
  const queryClient = useQueryClient();
  const plans = useQuery(plansQuery(org.id));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [homeBranchId, setHomeBranchId] = useState(branchId ?? branches[0]?.id ?? "");
  const [planId, setPlanId] = useState("none");
  const [startDate, setStartDate] = useState(() => todayIn(org.timezone));
  const [key, renewKey] = useActionKey();
  const { busy, error, run } = useBusy();
  const plan = plans.data?.find((p) => p.id === planId);

  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const member = await api(routes.createMember, {
        params: { orgId: org.id },
        body: { name, homeBranchId, ...(phone && { phone }), ...(email && { email }) },
      });
      await queryClient.invalidateQueries({ queryKey: ["members", org.id] });
      if (plan)
        try {
          await apiWithKey(key)(routes.enrolMember, {
            params: { orgId: org.id, memberId: member.id },
            body: { planId: plan.id, startDate },
          });
          renewKey();
        } catch (e) {
          // The member exists now: open them, and say what is left to do.
          toast.error(`${name} was added, but not signed up to ${plan.name}: ${messageOf(e)}`);
        }
      onAdded(member.id);
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add member</DialogTitle>
          <DialogDescription>
            Their phone or email lets them find this gym in the member app.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-4">
          <Field id="m-name" label="Name">
            <Input id="m-name" required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="m-phone" label="Phone">
              <Input
                id="m-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            <Field id="m-email" label="Email">
              <Input
                id="m-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value.trim())}
              />
            </Field>
          </div>
          {branches.length > 1 && (
            <Field id="m-branch" label="Home branch">
              <Select value={homeBranchId} onValueChange={setHomeBranchId}>
                <SelectTrigger id="m-branch" className="w-full">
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
          <Field id="m-plan" label="Plan">
            <Select value={planId} onValueChange={setPlanId}>
              <SelectTrigger id="m-plan" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No plan yet</SelectItem>
                {plans.data?.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {durationLabel(p)} · {formatPaise(p.totalPaise)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {plan && (
            <Field
              id="m-start"
              label="Starts on"
              hint="The invoice appears on their profile, where you can take the payment."
            >
              <Input
                id="m-start"
                type="date"
                required
                min={todayIn(org.timezone)}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </Field>
          )}
          {error && <ErrorAlert message={error} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !homeBranchId}>
              Add member
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
