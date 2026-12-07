import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Switch, View } from "react-native";
import { api, messageOf, routes } from "@/lib/api";
import { useAuth, useOrgId } from "@/lib/auth";
import { formatWhen } from "@/lib/format";
import {
  Body,
  Button,
  Card,
  ErrorText,
  Field,
  Heading,
  Loading,
  Muted,
  Screen,
  styles,
} from "@/ui";
import { myGymsQuery } from "../gyms";

const CONFIRM = "DELETE MY ACCOUNT";
type Category = "reminders" | "engagement";

export default function ProfileScreen() {
  const orgId = useOrgId();
  const router = useRouter();
  const { signOut } = useAuth();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api(routes.getMe) });
  const gyms = useQuery(myGymsQuery);
  const prefs = useQuery({
    queryKey: ["my-prefs", orgId],
    queryFn: () => api(routes.getMyNotificationPreferences, { params: { orgId } }),
  });
  const requests = useQuery({
    queryKey: ["privacy-requests"],
    queryFn: () => api(routes.listPrivacyRequests),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");

  const run = async (what: string, work: () => Promise<unknown>) => {
    setBusy(what);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };
  const mute = (category: Category, muted: boolean) =>
    run("prefs", async () => {
      const current = prefs.data?.mutedCategories ?? [];
      const next = muted
        ? [...new Set([...current, category])]
        : current.filter((c) => c !== category);
      const saved = await api(routes.updateMyNotificationPreferences, {
        params: { orgId },
        body: { mutedCategories: next },
      });
      queryClient.setQueryData(["my-prefs", orgId], saved);
    });
  const lastExport = requests.data?.find((r) => r.kind === "export");

  return (
    <Screen
      title="Profile"
      onRefresh={() => Promise.all([me.refetch(), prefs.refetch(), requests.refetch()])}
    >
      <Card>
        <Heading>
          {me.data?.name ?? gyms.data?.find((g) => g.orgId === orgId)?.memberName ?? "You"}
        </Heading>
        {me.data ? <Muted>{me.data.email ?? me.data.phone}</Muted> : <Loading />}
        {(gyms.data?.length ?? 0) > 1 && (
          <Button label="Switch gym" variant="outline" onPress={() => router.push("/gyms")} />
        )}
      </Card>

      <Card>
        <Heading>Messages from your gym</Heading>
        <Muted>Messages about payments and cancelled classes always reach you.</Muted>
        {!prefs.data ? (
          <Loading />
        ) : (
          (
            [
              ["reminders", "Reminders (renewals, upcoming classes)"],
              ["engagement", "Encouragement (for example when you have not come in a while)"],
            ] as const
          ).map(([category, label]) => (
            <View key={category} style={[styles.row, { justifyContent: "space-between" }]}>
              <View style={{ flex: 1 }}>
                <Body>{label}</Body>
              </View>
              <Switch
                accessibilityLabel={label}
                value={!prefs.data.mutedCategories.includes(category)}
                disabled={busy === "prefs"}
                onValueChange={(on) => void mute(category, !on)}
              />
            </View>
          ))
        )}
      </Card>

      <Card>
        <Heading>Your data</Heading>
        <Muted>
          Get a copy of everything we hold about you. It is ready within minutes and kept for 7
          days.
        </Muted>
        {lastExport && (
          <Body>
            Last copy asked for {formatWhen(lastExport.requestedAt)}:{" "}
            {lastExport.status === "done"
              ? "ready"
              : lastExport.status === "pending"
                ? "being prepared"
                : "failed"}
            .
          </Body>
        )}
        <Button
          label="Ask for a copy of my data"
          variant="outline"
          busy={busy === "export"}
          onPress={() =>
            void run("export", async () => {
              await api(routes.requestDataExport);
              await requests.refetch();
            })
          }
        />
      </Card>

      <Card>
        <Heading>Delete my account</Heading>
        <Muted>
          Removes your account and personal data at every gym. Tax invoices and payments stay,
          without your name. This cannot be undone.
        </Muted>
        {deleting ? (
          <>
            <Field
              label={`Type ${CONFIRM} to confirm`}
              value={typed}
              onChangeText={setTyped}
              autoCapitalize="characters"
            />
            <Button
              label="Delete my account"
              variant="danger"
              disabled={typed !== CONFIRM}
              busy={busy === "erase"}
              onPress={() =>
                void run("erase", async () => {
                  await api(routes.requestErasure, { body: { confirm: CONFIRM } });
                  await signOut();
                })
              }
            />
            <Button label="Keep my account" variant="outline" onPress={() => setDeleting(false)} />
          </>
        ) : (
          <Button label="Delete my account…" variant="outline" onPress={() => setDeleting(true)} />
        )}
      </Card>

      {error && <ErrorText>{error}</ErrorText>}
      <Button
        label="Sign out"
        variant="outline"
        busy={busy === "signout"}
        onPress={() => void run("signout", signOut)}
      />
    </Screen>
  );
}
