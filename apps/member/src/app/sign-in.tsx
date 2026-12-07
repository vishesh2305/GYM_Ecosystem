import { useState } from "react";
import { Platform } from "react-native";
import { messageOf, publicApi, routes } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Body, Button, Card, ErrorText, Field, Muted, Screen } from "@/ui";

const DEVICE = Platform.select({ ios: "iPhone", android: "Android phone", default: "Web" });

export default function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const sendCode = () =>
    run(async () => {
      const res = await publicApi(routes.requestOtp, {
        body: { channel: "email", email: email.trim() },
      });
      setChallengeId(res.challengeId);
    });
  const verify = () =>
    run(async () => {
      if (!challengeId) return;
      const pair = await publicApi(routes.verifyOtp, {
        body: { challengeId, code: code.trim(), deviceName: DEVICE },
      });
      await signIn(pair);
    });

  return (
    <Screen title="Sign in">
      <Muted>Use the email address your gym has for you. We will email you a code.</Muted>
      <Card>
        {challengeId === null ? (
          <>
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              inputMode="email"
              onSubmitEditing={() => void sendCode()}
            />
            <Button
              label="Email me a code"
              busy={busy}
              disabled={!email.trim()}
              onPress={() => void sendCode()}
            />
          </>
        ) : (
          <>
            <Body>We sent a 6-digit code to {email.trim()}.</Body>
            <Field
              label="Code"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              onSubmitEditing={() => void verify()}
            />
            <Button
              label="Sign in"
              busy={busy}
              disabled={code.trim().length !== 6}
              onPress={() => void verify()}
            />
            <Button
              label="Use a different email"
              variant="outline"
              onPress={() => {
                setChallengeId(null);
                setCode("");
              }}
            />
          </>
        )}
        {error && <ErrorText>{error}</ErrorText>}
      </Card>
    </Screen>
  );
}
