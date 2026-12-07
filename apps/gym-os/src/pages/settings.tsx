import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
import { FormDialog } from "@/components/form-dialog";
import { EmptyRow, TableCard } from "@/components/table-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatDateTime } from "@/lib/desk";
import { useBusy } from "@/lib/use-busy";
import { useGym, type Gym } from "./gym-layout";

type Branch = Gym["branches"][number];
type OrgChanges = {
  name?: string;
  gstin?: string | null;
  timezone?: string;
  slug?: string;
  about?: string | null;
  published?: boolean;
};

const KYC: Record<Gym["org"]["kycStatus"], ReactNode> = {
  pending: <Badge variant="secondary">Being checked</Badge>,
  verified: <Badge>Verified</Badge>,
  rejected: <Badge variant="destructive">Not verified: contact support</Badge>,
};

export function SettingsPage() {
  const { org } = useGym();
  const isOwner = org.myRole === "owner";
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {isOwner && <BusinessCard />}
      {isOwner && <PublicPageCard />}
      <BranchesCard />
      <TabletsCard />
      {isOwner && <SupportAccessCard />}
    </div>
  );
}

/** Save part of the gym's details (owner only), then refresh everything that shows them. */
function useSaveOrg() {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const { busy, error, run } = useBusy();
  const [saved, setSaved] = useState(false);
  const save = (body: OrgChanges) =>
    void run(async () => {
      setSaved(false);
      await api(routes.updateOrganisation, { params: { orgId: org.id }, body });
      await queryClient.invalidateQueries({ queryKey: ["org", org.id] });
      await queryClient.invalidateQueries({ queryKey: ["orgs"] });
      setSaved(true);
    });
  return { busy, error, saved, save };
}

function SaveRow({ busy, error, saved }: { busy: boolean; error: string | null; saved: boolean }) {
  return (
    <>
      {error && <ErrorAlert message={error} />}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>
          Save
        </Button>
        {saved && !busy && <span className="text-sm text-muted-foreground">Saved.</span>}
      </div>
    </>
  );
}

function BusinessCard() {
  const { org } = useGym();
  const [name, setName] = useState(org.name);
  const [gstin, setGstin] = useState(org.gstin ?? "");
  const [timezone, setTimezone] = useState(org.timezone);
  const { busy, error, saved, save } = useSaveOrg();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save({ name, gstin: gstin.trim() || null, timezone });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Business</CardTitle>
        <CardDescription>
          Printed on invoices from now on. Business check: {KYC[org.kycStatus]}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid max-w-xl gap-4">
          <Field id="org-name" label="Business name">
            <Input
              id="org-name"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field
            id="org-gstin"
            label="GSTIN"
            hint="Leave empty if the gym is not registered for GST."
          >
            <Input
              id="org-gstin"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
            />
          </Field>
          <Field
            id="org-tz"
            label="Time zone"
            hint="Days, due dates and reports follow it. Asia/Kolkata for India."
          >
            <Input
              id="org-tz"
              required
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            />
          </Field>
          <SaveRow busy={busy} error={error} saved={saved} />
        </form>
      </CardContent>
    </Card>
  );
}

function PublicPageCard() {
  const { org } = useGym();
  const [slug, setSlug] = useState(org.slug ?? "");
  const [about, setAbout] = useState(org.about ?? "");
  const [published, setPublished] = useState(org.published);
  const { busy, error, saved, save } = useSaveOrg();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save({ ...(slug && { slug }), about: about.trim() || null, published });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Public page</CardTitle>
        <CardDescription>
          A page people can find before they join: your plans, branches and timetable.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid max-w-xl gap-4">
          <Field
            id="org-slug"
            label="Page address"
            hint="Lower-case letters, digits and hyphens, for example iron-temple-pune."
          >
            <Input
              id="org-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
            />
          </Field>
          <Field id="org-about" label="About the gym">
            <Textarea id="org-about" value={about} onChange={(e) => setAbout(e.target.value)} />
          </Field>
          <div className="flex items-center gap-2">
            <Checkbox
              id="org-published"
              checked={published}
              onCheckedChange={(on) => setPublished(on === true)}
            />
            <Label htmlFor="org-published">Show the page to the public</Label>
          </div>
          <SaveRow busy={busy} error={error} saved={saved} />
        </form>
      </CardContent>
    </Card>
  );
}

function BranchesCard() {
  const { branches } = useGym();
  // undefined: closed; null: a new branch; a branch: editing it.
  const [editing, setEditing] = useState<Branch | null | undefined>(undefined);
  return (
    <section className="grid gap-3">
      <div className="flex items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">Branches</h2>
        <Button variant="outline" onClick={() => setEditing(null)}>
          <Plus /> Add branch
        </Button>
      </div>
      <TableCard>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Name</TableHead>
            <TableHead>Address</TableHead>
            <TableHead className="hidden md:table-cell">Phone</TableHead>
            <TableHead className="pr-4" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {branches.map((b) => (
            <TableRow key={b.id}>
              <TableCell className="pl-4 font-medium">{b.name}</TableCell>
              <TableCell>
                {[b.addressLine, b.city, b.state, b.postalCode].filter(Boolean).join(", ")}
              </TableCell>
              <TableCell className="hidden md:table-cell">{b.phone}</TableCell>
              <TableCell className="pr-4 text-right">
                <Button variant="ghost" size="sm" onClick={() => setEditing(b)}>
                  Edit
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </TableCard>
      {editing !== undefined && (
        <BranchDialog branch={editing} onClose={() => setEditing(undefined)} />
      )}
    </section>
  );
}

function BranchDialog({ branch, onClose }: { branch: Branch | null; onClose: () => void }) {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const [name, setName] = useState(branch?.name ?? "");
  const [addressLine, setAddressLine] = useState(branch?.addressLine ?? "");
  const [city, setCity] = useState(branch?.city ?? "");
  const [state, setState] = useState(branch?.state ?? "");
  const [postalCode, setPostalCode] = useState(branch?.postalCode ?? "");
  const [phone, setPhone] = useState(branch?.phone ?? "");
  const { busy, error, run } = useBusy();

  const save = () =>
    void run(async () => {
      // shortcut: empty optional fields are left out, so they cannot be cleared here; add a "clear" when asked.
      const body = {
        name,
        city,
        ...(addressLine.trim() && { addressLine: addressLine.trim() }),
        ...(state.trim() && { state: state.trim() }),
        ...(postalCode.trim() && { postalCode: postalCode.trim() }),
        ...(phone.trim() && { phone: phone.trim() }),
      };
      if (branch)
        await api(routes.updateBranch, { params: { orgId: org.id, branchId: branch.id }, body });
      else await api(routes.createBranch, { params: { orgId: org.id }, body });
      await queryClient.invalidateQueries({ queryKey: ["branches", org.id] });
      onClose();
    });

  return (
    <FormDialog
      title={branch ? `Edit ${branch.name}` : "Add a branch"}
      submit="Save"
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
    >
      <Field id="b-name" label="Name">
        <Input id="b-name" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="b-address" label="Address">
        <Input
          id="b-address"
          value={addressLine}
          onChange={(e) => setAddressLine(e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="b-city" label="City">
          <Input id="b-city" required value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
        <Field id="b-state" label="State" hint="Printed as place of supply on invoices.">
          <Input id="b-state" value={state} onChange={(e) => setState(e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field id="b-postal" label="PIN code">
          <Input id="b-postal" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} />
        </Field>
        <Field id="b-phone" label="Phone">
          <Input id="b-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>
    </FormDialog>
  );
}

function SupportAccessCard() {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const grants = useQuery({
    queryKey: ["support-access", org.id],
    queryFn: () => api(routes.listSupportAccess, { params: { orgId: org.id } }),
  });
  const { busy, error, run } = useBusy();
  const [granting, setGranting] = useState(false);
  const [openedAt] = useState(() => Date.now());

  const end = (grantId: string) =>
    void run(async () => {
      await api(routes.revokeSupportAccess, { params: { orgId: org.id, grantId } });
      await queryClient.invalidateQueries({ queryKey: ["support-access", org.id] });
    });

  return (
    <section className="grid gap-3">
      <div className="flex items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-lg font-semibold">Support access</h2>
          <p className="text-sm text-muted-foreground">
            Let our support team look at this gym&apos;s data (read only) for a few hours. Every
            look is recorded.
          </p>
        </div>
        <Button variant="outline" onClick={() => setGranting(true)}>
          Give access
        </Button>
      </div>
      {error && <ErrorAlert message={error} />}
      {grants.isError ? (
        <ErrorAlert message={messageOf(grants.error)} />
      ) : (
        <TableCard>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Reason</TableHead>
              <TableHead>Until</TableHead>
              <TableHead className="text-right">Looks</TableHead>
              <TableHead className="pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!grants.data ? (
              <EmptyRow columns={4}>Loading…</EmptyRow>
            ) : grants.data.length === 0 ? (
              <EmptyRow columns={4}>Support has never had access.</EmptyRow>
            ) : (
              grants.data.map((g) => (
                <TableRow key={g.id}>
                  <TableCell className="pl-4">{g.reason}</TableCell>
                  <TableCell>
                    {g.revokedAt
                      ? `Ended ${formatDateTime(g.revokedAt, org.timezone)}`
                      : formatDateTime(g.expiresAt, org.timezone)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{g.views}</TableCell>
                  <TableCell className="pr-4 text-right">
                    {!g.revokedAt && Date.parse(g.expiresAt) > openedAt && (
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => end(g.id)}>
                        End now
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </TableCard>
      )}
      {granting && <GrantDialog onClose={() => setGranting(false)} />}
    </section>
  );
}

function GrantDialog({ onClose }: { onClose: () => void }) {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const [hours, setHours] = useState("4");
  const [reason, setReason] = useState("");
  const { busy, error, run } = useBusy();
  return (
    <FormDialog
      title="Give support access"
      description="Support can read, not change, this gym's data until the time runs out or you end it."
      submit="Give access"
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(async () => {
          await api(routes.grantSupportAccess, {
            params: { orgId: org.id },
            body: { hours: Number(hours), reason },
          });
          await queryClient.invalidateQueries({ queryKey: ["support-access", org.id] });
          onClose();
        })
      }
      onClose={onClose}
    >
      <Field id="grant-hours" label="For how many hours">
        <Input
          id="grant-hours"
          type="number"
          min={1}
          max={72}
          required
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </Field>
      <Field id="grant-reason" label="Why" hint="For example the problem you asked support about.">
        <Input
          id="grant-reason"
          required
          minLength={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

type NewTablet = { name: string; token: string };

/** Entrance tablets (ADR 013): members scan their gym pass there to check themselves in. */
function TabletsCard() {
  const { org, branches } = useGym();
  const queryClient = useQueryClient();
  const tablets = useQuery({
    queryKey: ["kiosks", org.id],
    queryFn: () => api(routes.listKiosks, { params: { orgId: org.id } }),
  });
  const { busy, error, run } = useBusy();
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<NewTablet | null>(null);
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? "";

  const remove = (kioskId: string) =>
    void run(async () => {
      await api(routes.revokeKiosk, { params: { orgId: org.id, kioskId } });
      await queryClient.invalidateQueries({ queryKey: ["kiosks", org.id] });
    });

  return (
    <section className="grid gap-3">
      <div className="flex items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-lg font-semibold">Entrance tablets</h2>
          <p className="text-sm text-muted-foreground">
            A tablet at the door where members scan the gym pass in their app to check in.
          </p>
        </div>
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus /> Add tablet
        </Button>
      </div>
      {error && <ErrorAlert message={error} />}
      {tablets.isError ? (
        <ErrorAlert message={messageOf(tablets.error)} />
      ) : (
        <TableCard>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Name</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Last used</TableHead>
              <TableHead className="pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!tablets.data ? (
              <EmptyRow columns={4}>Loading…</EmptyRow>
            ) : tablets.data.length === 0 ? (
              <EmptyRow columns={4}>No entrance tablets yet.</EmptyRow>
            ) : (
              tablets.data.map((k) => (
                <TableRow key={k.id}>
                  <TableCell className="pl-4 font-medium">{k.name}</TableCell>
                  <TableCell>{branchName(k.branchId)}</TableCell>
                  <TableCell>
                    {k.lastSeenAt ? formatDateTime(k.lastSeenAt, org.timezone) : "Never"}
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Remove ${k.name}? It stops working at once.`)) remove(k.id);
                      }}
                    >
                      Remove
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </TableCard>
      )}
      {adding && (
        <TabletDialog
          onClose={() => setAdding(false)}
          onCreated={(t) => {
            setAdding(false);
            setCreated(t);
          }}
        />
      )}
      {created && <PairDialog tablet={created} onClose={() => setCreated(null)} />}
    </section>
  );
}

function TabletDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (tablet: NewTablet) => void;
}) {
  const { org, branches, branchId: picked } = useGym();
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState(picked ?? branches[0]?.id ?? "");
  const [name, setName] = useState("Entrance");
  const { busy, error, run } = useBusy();
  return (
    <FormDialog
      title="Add an entrance tablet"
      submit="Add tablet"
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(async () => {
          const k = await api(routes.createKiosk, {
            params: { orgId: org.id, branchId },
            body: { name },
          });
          await queryClient.invalidateQueries({ queryKey: ["kiosks", org.id] });
          onCreated({ name: k.name, token: k.token });
        })
      }
      onClose={onClose}
    >
      {branches.length > 1 && (
        <Field id="k-branch" label="Branch">
          <Select value={branchId} onValueChange={setBranchId}>
            <SelectTrigger id="k-branch" className="w-full">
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
      <Field id="k-name" label="Name" hint="For example the door it stands at.">
        <Input
          id="k-name"
          required
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

/** The tablet's code is shown once: as a set-up link (QR code) and as text to paste. */
function PairDialog({ tablet, onClose }: { tablet: NewTablet; onClose: () => void }) {
  const link = `${location.origin}/kiosk#pair=${encodeURIComponent(tablet.token)}`;
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    void QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr);
  }, [link]);
  return (
    <FormDialog
      title={`Set up ${tablet.name}`}
      description={`Scan this QR code with the tablet's camera, or open ${location.origin}/kiosk on the tablet and paste the code below. The code is shown only now.`}
      submit="Done"
      busy={false}
      error={null}
      onSubmit={onClose}
      onClose={onClose}
    >
      {qr && <img src={qr} alt="Set-up QR code for the tablet" className="mx-auto size-60" />}
      <Field id="k-token" label="Tablet code">
        <Input id="k-token" readOnly value={tablet.token} onFocus={(e) => e.target.select()} />
      </Field>
    </FormDialog>
  );
}
