import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { api, messageOf, routes, storeFor } from "@/lib/api";
import { useOrgId } from "@/lib/auth";
import { currentMembership, formatPaise, membershipLine, today } from "@/lib/format";
import { passCode, secondsLeft } from "@/lib/totp";
import { Body, Card, ErrorText, Heading, Loading, Muted, Screen, colors } from "@/ui";
import { myGymsQuery } from "../gyms";

/** The pass is kept on the phone so it works at the door without a connection. */
async function getPass(orgId: string) {
  const saved = storeFor(`gym.pass.${orgId}`);
  try {
    const pass = await api(routes.getMyPass, { params: { orgId } });
    await saved.set(JSON.stringify(pass));
    return pass;
  } catch (e) {
    const offline = await saved.get();
    if (offline)
      return JSON.parse(offline) as Awaited<ReturnType<typeof api<typeof routes.getMyPass>>>;
    throw e;
  }
}

/** A clock that ticks every second while the screen is open. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export default function PassScreen() {
  const orgId = useOrgId();
  const gyms = useQuery(myGymsQuery);
  const gym = gyms.data?.find((g) => g.orgId === orgId);
  const pass = useQuery({
    queryKey: ["pass", orgId],
    queryFn: () => getPass(orgId),
    staleTime: Infinity,
  });
  const memberships = useQuery({
    queryKey: ["my-memberships", orgId],
    queryFn: () => api(routes.listMyMemberships, { params: { orgId } }),
  });
  const balance = useQuery({
    queryKey: ["my-balance", orgId],
    queryFn: () => api(routes.getMyBalance, { params: { orgId } }),
  });
  const occupancy = useQuery({
    queryKey: ["my-occupancy", orgId],
    queryFn: () => api(routes.getMyGymOccupancy, { params: { orgId } }),
    refetchInterval: 60_000,
  });
  const now = useNow();
  const day = today();
  const current = memberships.data && currentMembership(memberships.data, day);

  return (
    <Screen
      title={gym?.orgName ?? "Your pass"}
      onRefresh={() =>
        Promise.all([pass.refetch(), memberships.refetch(), balance.refetch(), occupancy.refetch()])
      }
    >
      <Card>
        <Heading>Show this at the entrance</Heading>
        {pass.data ? (
          <View style={{ alignItems: "center", gap: 12, paddingVertical: 8 }}>
            <View
              accessible
              accessibilityLabel="Gym pass QR code"
              style={{ padding: 12, backgroundColor: "#fff" }}
            >
              <QRCode value={passCode(pass.data, now)} size={220} color={colors.text} />
            </View>
            <Muted>Changes in {secondsLeft(now)} s. Works without internet.</Muted>
          </View>
        ) : pass.isError ? (
          <ErrorText>{messageOf(pass.error)}</ErrorText>
        ) : (
          <Loading />
        )}
        {gym && <Body>{gym.memberName}</Body>}
      </Card>
      <Card>
        <Heading>Membership</Heading>
        {memberships.data ? <Body>{membershipLine(current, day)}</Body> : <Loading />}
        {balance.data && balance.data.balancePaise > 0 && (
          <ErrorText>{formatPaise(balance.data.balancePaise)} due. Pay it in Payments.</ErrorText>
        )}
      </Card>
      {occupancy.data && (
        <Card>
          <Heading>In the gym now</Heading>
          {occupancy.data.branches.map((b) => (
            <Body key={b.branchId}>
              {b.name}: {b.count} {b.count === 1 ? "person" : "people"}
            </Body>
          ))}
        </Card>
      )}
    </Screen>
  );
}
