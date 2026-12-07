import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { useState, type ReactNode } from "react";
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
import { api, messageOf, routes } from "@/lib/api";
import { formatDateTime } from "@/lib/desk";
import { roleLabel, type StaffRole } from "@/lib/roles";
import { useBusy } from "@/lib/use-busy";
import { useGym } from "./gym-layout";

const listStaff = (orgId: string) => api(routes.listStaff, { params: { orgId } });
type StaffMember = Awaited<ReturnType<typeof listStaff>>[number];

const ROLES: StaffRole[] = ["owner", "manager", "front_desk", "trainer"];

/** "All branches" for an empty list (the API's meaning), otherwise the branch names. */
function useBranchNames() {
  const { branches } = useGym();
  return (ids: string[]) =>
    ids.length === 0
      ? "All branches"
      : ids.map((id) => branches.find((b) => b.id === id)?.name ?? "Other branch").join(", ");
}

export function StaffPage() {
  const { org } = useGym();
  const isOwner = org.myRole === "owner";
  const queryClient = useQueryClient();
  const branchNames = useBranchNames();
  const staff = useQuery({ queryKey: ["staff", org.id], queryFn: () => listStaff(org.id) });
  const invites = useQuery({
    queryKey: ["invites", org.id],
    queryFn: () => api(routes.listInvites, { params: { orgId: org.id } }),
  });
  const me = useQuery({ queryKey: ["me"], queryFn: () => api(routes.getMe) });
  // The branches I am limited to (none: every branch). Invites must stay within them.
  const myBranchIds = staff.data?.find((s) => s.userId === me.data?.id)?.branchIds ?? [];
  const { busy, error, run } = useBusy();
  const [dialog, setDialog] = useState<ReactNode>(null);
  const close = () => setDialog(null);

  const revoke = (inviteId: string) =>
    void run(async () => {
      await api(routes.revokeInvite, { params: { orgId: org.id, inviteId } });
      await queryClient.invalidateQueries({ queryKey: ["invites", org.id] });
    });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Staff</h1>
        <Button
          disabled={!staff.data || !me.data}
          onClick={() => setDialog(<InviteDialog myBranchIds={myBranchIds} onClose={close} />)}
        >
          <UserPlus /> Invite
        </Button>
      </div>
      {error && <ErrorAlert message={error} />}

      {staff.isError ? (
        <ErrorAlert message={messageOf(staff.error)} />
      ) : (
        <TableCard>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Branches</TableHead>
              <TableHead className="hidden md:table-cell">Joined</TableHead>
              <TableHead className="pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!staff.data ? (
              <EmptyRow columns={5}>Loading…</EmptyRow>
            ) : (
              staff.data.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="pl-4">
                    <div className="font-medium">{s.name ?? s.email ?? s.phone}</div>
                    {s.name && (
                      <div className="text-sm text-muted-foreground">{s.email ?? s.phone}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    {roleLabel[s.role]}{" "}
                    {s.status === "suspended" && <Badge variant="destructive">Suspended</Badge>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{branchNames(s.branchIds)}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {formatDateTime(s.joinedAt, org.timezone)}
                  </TableCell>
                  <TableCell className="pr-4 text-right whitespace-nowrap">
                    {isOwner && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDialog(<EditStaffDialog staff={s} onClose={close} />)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDialog(<RemoveStaffDialog staff={s} onClose={close} />)}
                        >
                          Remove
                        </Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </TableCard>
      )}

      <h2 className="mt-2 text-lg font-semibold">Waiting to join</h2>
      {invites.isError ? (
        <ErrorAlert message={messageOf(invites.error)} />
      ) : (
        <TableCard>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Sent to</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Branches</TableHead>
              <TableHead className="hidden md:table-cell">Link works until</TableHead>
              <TableHead className="pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!invites.data ? (
              <EmptyRow columns={5}>Loading…</EmptyRow>
            ) : invites.data.length === 0 ? (
              <EmptyRow columns={5}>No invites waiting.</EmptyRow>
            ) : (
              invites.data.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="pl-4 font-medium">{i.destination}</TableCell>
                  <TableCell>{roleLabel[i.role]}</TableCell>
                  <TableCell className="hidden md:table-cell">{branchNames(i.branchIds)}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {formatDateTime(i.expiresAt, org.timezone)}
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => revoke(i.id)}>
                      Cancel invite
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </TableCard>
      )}
      {dialog}
    </div>
  );
}

/** Tick the branches someone works at; none ticked means every branch. */
function BranchPicker({
  value,
  onChange,
  noneMeansAll = true,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  noneMeansAll?: boolean;
}) {
  const { branches } = useGym();
  if (branches.length < 2) return null;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Branches</legend>
      {branches.map((b) => (
        <div key={b.id} className="flex items-center gap-2">
          <Checkbox
            id={`branch-${b.id}`}
            checked={value.includes(b.id)}
            onCheckedChange={(on) =>
              onChange(on === true ? [...value, b.id] : value.filter((id) => id !== b.id))
            }
          />
          <Label htmlFor={`branch-${b.id}`}>{b.name}</Label>
        </div>
      ))}
      {noneMeansAll && (
        <p className="text-xs text-muted-foreground">Leave all unticked for every branch.</p>
      )}
    </fieldset>
  );
}

function RoleSelect({
  id,
  roles,
  value,
  onChange,
}: {
  id: string;
  roles: StaffRole[];
  value: StaffRole;
  onChange: (role: StaffRole) => void;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(roles.find((r) => r === v) ?? value)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roles.map((r) => (
          <SelectItem key={r} value={r}>
            {roleLabel[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Run a change, refresh the staff and invite lists, close the dialog. */
function useStaffAction(onClose: () => void) {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const busy = useBusy();
  const act = (work: () => Promise<unknown>) =>
    void busy.run(async () => {
      await work();
      await queryClient.invalidateQueries({ queryKey: ["staff", org.id] });
      await queryClient.invalidateQueries({ queryKey: ["invites", org.id] });
      onClose();
    });
  return { ...busy, act };
}

function InviteDialog({ myBranchIds, onClose }: { myBranchIds: string[]; onClose: () => void }) {
  const { org } = useGym();
  // Managers may invite front desk staff and trainers only (the API checks this too).
  const roles: StaffRole[] = org.myRole === "owner" ? ROLES : ["front_desk", "trainer"];
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("front_desk");
  // Someone limited to some branches can only invite to those: start with all of them ticked.
  const [branchIds, setBranchIds] = useState<string[]>(myBranchIds);
  const { busy, error, act } = useStaffAction(onClose);
  return (
    <FormDialog
      title="Invite to the staff"
      description="They get an email with a link. They sign in with that email and set up two-step verification."
      submit="Send invite"
      busy={busy}
      error={error}
      onSubmit={() =>
        act(() =>
          api(routes.inviteStaff, {
            params: { orgId: org.id },
            body: { channel: "email", email: email.trim(), role, branchIds },
          }),
        )
      }
      onClose={onClose}
    >
      <Field id="invite-email" label="Email">
        <Input
          id="invite-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field id="invite-role" label="Role">
        <RoleSelect id="invite-role" roles={roles} value={role} onChange={setRole} />
      </Field>
      <BranchPicker
        value={branchIds}
        onChange={setBranchIds}
        noneMeansAll={myBranchIds.length === 0}
      />
    </FormDialog>
  );
}

function EditStaffDialog({ staff, onClose }: { staff: StaffMember; onClose: () => void }) {
  const { org } = useGym();
  const [role, setRole] = useState(staff.role);
  const [branchIds, setBranchIds] = useState(staff.branchIds);
  const [suspended, setSuspended] = useState(staff.status === "suspended");
  const { busy, error, act } = useStaffAction(onClose);
  return (
    <FormDialog
      title={`Edit ${staff.name ?? staff.email ?? "staff member"}`}
      submit="Save"
      busy={busy}
      error={error}
      onSubmit={() =>
        act(() =>
          api(routes.updateStaff, {
            params: { orgId: org.id, staffId: staff.id },
            body: { role, branchIds, status: suspended ? "suspended" : "active" },
          }),
        )
      }
      onClose={onClose}
    >
      <Field id="staff-role" label="Role">
        <RoleSelect id="staff-role" roles={ROLES} value={role} onChange={setRole} />
      </Field>
      <BranchPicker value={branchIds} onChange={setBranchIds} />
      <div className="flex items-center gap-2">
        <Checkbox
          id="staff-suspended"
          checked={suspended}
          onCheckedChange={(on) => setSuspended(on === true)}
        />
        <Label htmlFor="staff-suspended">
          Suspended (cannot open this gym until turned back on)
        </Label>
      </div>
    </FormDialog>
  );
}

function RemoveStaffDialog({ staff, onClose }: { staff: StaffMember; onClose: () => void }) {
  const { org } = useGym();
  const { busy, error, act } = useStaffAction(onClose);
  return (
    <FormDialog
      title={`Remove ${staff.name ?? staff.email ?? "this person"}?`}
      description="They lose access to this gym at once. Invite them again to bring them back."
      submit="Remove"
      busy={busy}
      error={error}
      onSubmit={() =>
        act(() => api(routes.removeStaff, { params: { orgId: org.id, staffId: staff.id } }))
      }
      onClose={onClose}
    >
      {null}
    </FormDialog>
  );
}
