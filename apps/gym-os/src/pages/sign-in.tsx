import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { safeNext, useAuth } from "@/app/auth";
import { CenteredPage } from "@/app/full-page";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, routes, signInCall } from "@/lib/api";
import { useBusy } from "@/lib/use-busy";

/** Sign in with a code sent by email (SMS is off on the free setup, ADR 020). */
export function SignInPage() {
  const { session, reload } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const { busy, error, setError, run } = useBusy();

  if (session.signedIn && !busy) return <Navigate to={next} replace />;

  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const sent = await api(routes.requestOtp, { body: { channel: "email", email } });
      setChallengeId(sent.challengeId);
      setCode("");
    });
  };

  const verify = (event: FormEvent) => {
    event.preventDefault();
    if (!challengeId) return;
    void run(async () => {
      await signInCall("/v1/auth/otp/verify", { challengeId, code, deviceName: "Gym OS" });
      await reload();
      await navigate(next, { replace: true });
    });
  };

  return (
    <CenteredPage>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Sign in to Gym OS</CardTitle>
          <CardDescription>
            {challengeId
              ? `We sent a 6-digit code to ${email}.`
              : "We will email you a code. No password needed."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {challengeId ? (
            <form onSubmit={verify} className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="code">Code</Label>
                <Input
                  id="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
              </div>
              {error && <ErrorAlert message={error} />}
              <Button type="submit" disabled={busy || code.length !== 6}>
                Sign in
              </Button>
              <Button
                type="button"
                variant="link"
                onClick={() => {
                  setChallengeId(null);
                  setError(null);
                }}
              >
                Use a different email
              </Button>
            </form>
          ) : (
            <form onSubmit={sendCode} className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value.trim())}
                />
              </div>
              {error && <ErrorAlert message={error} />}
              <Button type="submit" disabled={busy}>
                Email me a code
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </CenteredPage>
  );
}
