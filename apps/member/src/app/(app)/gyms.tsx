import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { useRouter } from "expo-router";
import { Pressable } from "react-native";
import { api, messageOf, routes } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Body, Button, Card, ErrorText, Heading, Loading, Muted, Screen, styles } from "@/ui";

export const myGymsQuery = { queryKey: ["my-gyms"], queryFn: () => api(routes.listMyGyms) };

export default function Gyms() {
  const { orgId, pickGym: setGym, signOut } = useAuth();
  const router = useRouter();
  const pickGym = useCallback(
    async (id: string) => {
      await setGym(id);
      router.replace("/");
    },
    [setGym, router],
  );
  const gyms = useQuery(myGymsQuery);
  const me = useQuery({ queryKey: ["me"], queryFn: () => api(routes.getMe) });
  const only = gyms.data?.length === 1 ? gyms.data[0] : undefined;

  // One gym: nothing to pick.
  useEffect(() => {
    if (only && orgId === null) void pickGym(only.orgId);
  }, [only, orgId, pickGym]);

  return (
    <Screen title="Your gyms" onRefresh={() => gyms.refetch()}>
      {gyms.isError && <ErrorText>{messageOf(gyms.error)}</ErrorText>}
      {!gyms.data ? (
        <Loading />
      ) : gyms.data.length === 0 ? (
        <Card>
          <Heading>No gym found yet</Heading>
          <Body>
            Ask the front desk to add you as a member with the email address{" "}
            {me.data?.email ?? "you signed in with"}. Then pull down to refresh.
          </Body>
        </Card>
      ) : (
        gyms.data.map((g) => (
          <Pressable
            key={g.orgId}
            accessibilityRole="button"
            onPress={() => void pickGym(g.orgId)}
            style={[styles.card, g.orgId === orgId && { borderColor: "#111" }]}
          >
            <Heading>{g.orgName}</Heading>
            <Muted>Member as {g.memberName}</Muted>
          </Pressable>
        ))
      )}
      <Button label="Sign out" variant="outline" onPress={() => void signOut()} />
    </Screen>
  );
}
