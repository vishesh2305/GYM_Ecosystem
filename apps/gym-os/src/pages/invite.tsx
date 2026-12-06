import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router";
import { useAuth } from "@/app/auth";
import { CenteredPage } from "@/app/full-page";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, routes } from "@/lib/api";
import { useBusy } from "@/lib/use-busy";
import { orgsQuery } from "./gyms";

/**
 * The link in a staff invite email. Accepting is a button, not automatic: the invite is for one phone or
 * email, and the person should see which account they are signed in with before joining.
 */
export function InvitePage() {
  const { token = "" } = useParams();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { busy, error, run } = useBusy();

  const accept = () =>
    void run(async () => {
      const org = await api(routes.acceptInvite, { body: { token } });
      await queryClient.invalidateQueries({ queryKey: orgsQuery.queryKey });
      await navigate(`/g/${org.id}`, { replace: true });
    });

  return (
    <CenteredPage>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Join the gym&apos;s staff</CardTitle>
          <CardDescription>
            You were invited to work at a gym on Gym OS. Accept to join it with the account you are
            signed in with now.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {error && <ErrorAlert message={error} />}
          <Button disabled={busy} onClick={accept}>
            Accept invite
          </Button>
          <Button variant="link" onClick={() => void signOut()}>
            Not you? Sign out and use another account
          </Button>
        </CardContent>
      </Card>
    </CenteredPage>
  );
}
