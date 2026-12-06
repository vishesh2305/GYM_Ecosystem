import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/app/auth";
import { CenteredPage, FullPageLoading } from "@/app/full-page";
import { ErrorAlert } from "@/components/error-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, messageOf, routes } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
import { useBusy } from "@/lib/use-busy";

export const orgsQuery = { queryKey: ["orgs"], queryFn: () => api(routes.listMyOrganisations) };

/** Which gym to open. With one gym it opens straight away (unless `?pick` asks for the list). */
export function GymsPage() {
  const { signOut } = useAuth();
  const [params] = useSearchParams();
  const orgs = useQuery(orgsQuery);
  const [adding, setAdding] = useState(false);

  if (orgs.isPending) return <FullPageLoading />;
  if (orgs.isError)
    return (
      <CenteredPage>
        <ErrorAlert message={messageOf(orgs.error)} />
      </CenteredPage>
    );
  const [only] = orgs.data;
  if (orgs.data.length === 1 && only && !params.has("pick"))
    return <Navigate to={`/g/${only.id}`} replace />;

  return (
    <CenteredPage>
      {orgs.data.length === 0 || adding ? (
        <CreateGym onCancel={orgs.data.length > 0 ? () => setAdding(false) : undefined} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Your gyms</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {orgs.data.map((org) => (
              <Link
                key={org.id}
                to={`/g/${org.id}`}
                className="flex items-center justify-between rounded-md border p-3 hover:bg-muted"
              >
                <span className="font-medium">{org.name}</span>
                <span className="flex items-center gap-2">
                  <Badge variant="secondary">{roleLabel[org.myRole]}</Badge>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </span>
              </Link>
            ))}
            <Button variant="outline" className="mt-2" onClick={() => setAdding(true)}>
              <Plus /> Add a gym
            </Button>
          </CardContent>
        </Card>
      )}
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Joining a gym&apos;s staff? Open the invite link from your email.
      </p>
      <Button variant="link" className="w-full" onClick={() => void signOut()}>
        Sign out
      </Button>
    </CenteredPage>
  );
}

function CreateGym({ onCancel }: { onCancel: (() => void) | undefined }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [branchName, setBranchName] = useState("Main");
  const [city, setCity] = useState("");
  const [gstin, setGstin] = useState("");
  const { busy, error, run } = useBusy();

  const create = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { organisation } = await api(routes.createOrganisation, {
        body: {
          name,
          ...(gstin && { gstin }),
          branch: { name: branchName, city },
        },
      });
      await queryClient.invalidateQueries({ queryKey: orgsQuery.queryKey });
      await navigate(`/g/${organisation.id}`);
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Add your gym</CardTitle>
        <CardDescription>You can add more branches and details later.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={create} className="grid gap-4">
          <Field id="gym-name" label="Gym name" value={name} onChange={setName} required />
          <Field
            id="branch-name"
            label="First branch"
            value={branchName}
            onChange={setBranchName}
            required
          />
          <Field id="city" label="City" value={city} onChange={setCity} required />
          <Field
            id="gstin"
            label="GSTIN (optional)"
            value={gstin}
            onChange={(v) => setGstin(v.toUpperCase())}
          />
          {error && <ErrorAlert message={error} />}
          <Button type="submit" disabled={busy}>
            Create gym
          </Button>
          {onCancel && (
            <Button type="button" variant="link" onClick={onCancel}>
              Back to your gyms
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} required={required} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
