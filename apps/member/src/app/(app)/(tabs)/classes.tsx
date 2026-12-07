import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { api, messageOf, routes } from "@/lib/api";
import { useOrgId } from "@/lib/auth";
import { formatWhen } from "@/lib/format";
import { Body, Button, Card, ErrorText, Heading, Loading, Muted, Screen } from "@/ui";

const listSessions = (orgId: string) =>
  api(routes.listMySessions, { params: { orgId }, query: {} });
type Session = Awaited<ReturnType<typeof listSessions>>[number];

/** What the member's booking means, in words. */
function bookingLine(s: Session): string | null {
  const b = s.myBooking;
  if (!b) return null;
  if (b.status === "confirmed") return "You are booked.";
  if (b.status === "waitlisted")
    return `You are number ${b.waitlistPosition ?? "?"} on the waiting list.`;
  if (b.status === "attended") return "You came. Well done!";
  if (b.status === "no_show") return "Marked as missed.";
  return null;
}

export default function ClassesScreen() {
  const orgId = useOrgId();
  const queryClient = useQueryClient();
  const sessions = useQuery({
    queryKey: ["my-sessions", orgId],
    queryFn: () => listSessions(orgId),
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [now] = useState(() => Date.now());

  const act = async (sessionId: string, work: () => Promise<unknown>) => {
    setBusyId(sessionId);
    setError(null);
    try {
      await work();
      await queryClient.invalidateQueries({ queryKey: ["my-sessions", orgId] });
    } catch (e) {
      setError({ id: sessionId, message: messageOf(e) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Screen title="Classes" onRefresh={() => sessions.refetch()}>
      <Muted>The next 7 days. Book a place; if a class is full you join the waiting list.</Muted>
      {sessions.isError && <ErrorText>{messageOf(sessions.error)}</ErrorText>}
      {!sessions.data ? (
        <Loading />
      ) : sessions.data.length === 0 ? (
        <Card>
          <Body>No classes in the next 7 days.</Body>
        </Card>
      ) : (
        sessions.data.map((s) => {
          const left = Math.max(0, s.capacity - s.booked);
          const live = s.myBooking?.status === "confirmed" || s.myBooking?.status === "waitlisted";
          const started = Date.parse(s.startsAt) <= now;
          const line = bookingLine(s);
          return (
            <Card key={s.id}>
              <Heading>{s.name}</Heading>
              <Muted>
                {formatWhen(s.startsAt)}
                {s.room ? `, ${s.room}` : ""}
              </Muted>
              {s.status === "cancelled" ? (
                <ErrorText>Cancelled{s.cancelReason ? `: ${s.cancelReason}` : ""}.</ErrorText>
              ) : (
                <Body>
                  {left > 0 ? `${left} of ${s.capacity} places left` : "Full"}
                  {s.waitlisted > 0 ? `, ${s.waitlisted} waiting` : ""}
                </Body>
              )}
              {line && <Body>{line}</Body>}
              {s.status === "scheduled" && !started && (
                <View>
                  {live && s.myBooking ? (
                    <Button
                      label={
                        s.myBooking.status === "waitlisted"
                          ? "Leave the waiting list"
                          : "Cancel my place"
                      }
                      variant="outline"
                      busy={busyId === s.id}
                      onPress={() =>
                        void act(s.id, () =>
                          api(routes.cancelMyBooking, {
                            params: { orgId, bookingId: s.myBooking?.id ?? "" },
                          }),
                        )
                      }
                    />
                  ) : (
                    <Button
                      label={left > 0 ? "Book" : "Join the waiting list"}
                      busy={busyId === s.id}
                      onPress={() =>
                        void act(s.id, () =>
                          api(routes.bookMySession, { params: { orgId, sessionId: s.id } }),
                        )
                      }
                    />
                  )}
                  {live && s.cancelWindowMinutes > 0 && (
                    <Muted>
                      Cancelling within{" "}
                      {s.cancelWindowMinutes % 60 === 0
                        ? `${s.cancelWindowMinutes / 60} h`
                        : `${s.cancelWindowMinutes} min`}{" "}
                      of the start counts as late.
                    </Muted>
                  )}
                </View>
              )}
              {error?.id === s.id && <ErrorText>{error.message}</ErrorText>}
            </Card>
          );
        })
      )}
    </Screen>
  );
}
