import { useQuery } from "@tanstack/react-query";
import QRCode from "qrcode";
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { safeNext, useAuth } from "@/app/auth";
import { CenteredPage, FullPageLoading } from "@/app/full-page";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, messageOf, routes, signInCall } from "@/lib/api";
import { useBusy } from "@/lib/use-busy";

type Setup = { secret: string; otpauthUrl: string };

/**
 * Two-step verification, which every staff page needs (the API refuses staff calls without it). First
 * time: set up an authenticator app and keep the recovery codes. Every sign-in after: enter a code.
 */
export function SecurityPage() {
  const { session, signOut } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const status = useQuery({
    queryKey: ["mfa-status"],
    queryFn: () => api(routes.getMfaStatus),
    enabled: !session.mfa,
  });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);

  if (session.mfa) return <Navigate to={next} replace />;
  if (status.isPending) return <FullPageLoading />;

  let step;
  if (status.isError) step = <ErrorAlert message={messageOf(status.error)} />;
  else if (recoveryCodes && !saved)
    step = <RecoveryCodes codes={recoveryCodes} onSaved={() => setSaved(true)} />;
  else if (status.data.totpEnabled || saved) step = <Verify next={next} afterSetup={saved} />;
  else if (setup)
    step = <ConfirmSetup setup={setup} onConfirmed={(codes) => setRecoveryCodes(codes)} />;
  else step = <StartSetup onStarted={setSetup} />;

  return (
    <CenteredPage>
      <Card>{step}</Card>
      <Button variant="link" className="mt-2 w-full" onClick={() => void signOut()}>
        Sign out
      </Button>
    </CenteredPage>
  );
}

function StartSetup({ onStarted }: { onStarted: (setup: Setup) => void }) {
  const { busy, error, run } = useBusy();
  return (
    <>
      <CardHeader>
        <CardTitle className="text-xl">Protect your account</CardTitle>
        <CardDescription>
          Gym OS holds members&apos; details and payments, so staff sign in with a second step: a
          code from an authenticator app such as Google Authenticator or Microsoft Authenticator.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {error && <ErrorAlert message={error} />}
        <Button
          disabled={busy}
          onClick={() => void run(async () => onStarted(await api(routes.setupTotp)))}
        >
          Set up the app
        </Button>
      </CardContent>
    </>
  );
}

function ConfirmSetup({
  setup,
  onConfirmed,
}: {
  setup: Setup;
  onConfirmed: (codes: string[]) => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const { busy, error, run } = useBusy();

  useEffect(() => {
    let live = true;
    void QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 200 }).then((url) => {
      if (live) setQr(url);
    });
    return () => {
      live = false;
    };
  }, [setup.otpauthUrl]);

  const confirm = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { recoveryCodes } = await api(routes.confirmTotp, { body: { code } });
      onConfirmed(recoveryCodes);
    });
  };

  return (
    <>
      <CardHeader>
        <CardTitle className="text-xl">Scan this code</CardTitle>
        <CardDescription>
          In your authenticator app, add an account and scan the picture. Then type the 6-digit code
          the app shows.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={confirm} className="grid gap-4">
          <div className="flex justify-center">
            {qr ? (
              <img src={qr} alt="QR code for your authenticator app" className="size-50" />
            ) : (
              <div className="size-50" />
            )}
          </div>
          <p className="text-center text-xs text-muted-foreground">
            Cannot scan? Enter this key instead:
            <br />
            <code className="font-mono text-sm break-all text-foreground select-all">
              {setup.secret}
            </code>
          </p>
          <CodeInput value={code} onChange={setCode} />
          {error && <ErrorAlert message={error} />}
          <Button type="submit" disabled={busy || code.length !== 6}>
            Turn on
          </Button>
        </form>
      </CardContent>
    </>
  );
}

function RecoveryCodes({ codes, onSaved }: { codes: string[]; onSaved: () => void }) {
  const text = codes.join("\n");
  return (
    <>
      <CardHeader>
        <CardTitle className="text-xl">Keep these recovery codes</CardTitle>
        <CardDescription>
          If you lose your phone, each code lets you in once. This is the only time they are shown.
          Print them or keep them in a password manager.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid grid-cols-2 gap-2 rounded-md bg-muted p-3 font-mono text-sm">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </CardContent>
      <CardFooter className="flex-col gap-2">
        <Button
          variant="outline"
          className="w-full"
          onClick={() => void navigator.clipboard.writeText(text)}
        >
          Copy
        </Button>
        <Button className="w-full" onClick={onSaved}>
          I have saved them
        </Button>
      </CardFooter>
    </>
  );
}

function Verify({ next, afterSetup }: { next: string; afterSetup: boolean }) {
  const { reload } = useAuth();
  const navigate = useNavigate();
  const [useRecovery, setUseRecovery] = useState(false);
  const [value, setValue] = useState("");
  const { busy, error, setError, run } = useBusy();

  const verify = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await signInCall(
        "/v1/auth/mfa/verify",
        useRecovery ? { recoveryCode: value.trim() } : { code: value },
      );
      await reload();
      await navigate(next, { replace: true });
    });
  };

  return (
    <>
      <CardHeader>
        <CardTitle className="text-xl">Two-step verification</CardTitle>
        <CardDescription>
          {useRecovery
            ? "Enter one of your recovery codes. Each works once."
            : afterSetup
              ? "All set. To finish signing in, enter the next code your app shows."
              : "Enter the 6-digit code from your authenticator app."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={verify} className="grid gap-4">
          {useRecovery ? (
            <div className="grid gap-2">
              <Label htmlFor="recovery">Recovery code</Label>
              <Input
                id="recovery"
                autoComplete="off"
                required
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
          ) : (
            <CodeInput value={value} onChange={setValue} />
          )}
          {error && <ErrorAlert message={error} />}
          <Button type="submit" disabled={busy || (!useRecovery && value.length !== 6)}>
            Continue
          </Button>
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setUseRecovery(!useRecovery);
              setValue("");
              setError(null);
            }}
          >
            {useRecovery ? "Use a code from the app" : "Lost your phone? Use a recovery code"}
          </Button>
        </form>
      </CardContent>
    </>
  );
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor="totp">Code from the app</Label>
      <Input
        id="totp"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
    </div>
  );
}
