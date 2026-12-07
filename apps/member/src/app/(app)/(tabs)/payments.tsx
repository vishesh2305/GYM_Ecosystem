import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { api, messageOf, routes } from "@/lib/api";
import { useOrgId } from "@/lib/auth";
import { PAY_PAGE_URL } from "@/lib/config";
import { dueOf, formatDate, formatPaise } from "@/lib/format";
import { Body, Button, Card, ErrorText, Heading, Loading, Muted, Screen } from "@/ui";
import { myGymsQuery } from "../gyms";

/** After paying, the payment gateway tells the API; keep checking for a minute until it shows. */
const WATCH_MS = 60_000;

export default function PaymentsScreen() {
  const orgId = useOrgId();
  const queryClient = useQueryClient();
  const gym = useQuery(myGymsQuery).data?.find((g) => g.orgId === orgId);
  const [watching, setWatching] = useState(false);
  useEffect(() => {
    if (!watching) return;
    const id = setTimeout(() => setWatching(false), WATCH_MS);
    return () => clearTimeout(id);
  }, [watching]);
  const balance = useQuery({
    queryKey: ["my-balance", orgId],
    queryFn: () => api(routes.getMyBalance, { params: { orgId } }),
    refetchInterval: watching ? 3000 : false,
  });
  const invoices = useQuery({
    queryKey: ["my-invoices", orgId],
    queryFn: () => api(routes.listMyInvoices, { params: { orgId } }),
    refetchInterval: watching ? 3000 : false,
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pay = async (invoiceId: string) => {
    setBusyId(invoiceId);
    setError(null);
    try {
      const order = await api(routes.payMyInvoiceOnline, { params: { orgId, invoiceId } });
      const back = Linking.createURL("paid");
      const page = new URLSearchParams({
        key: order.keyId,
        order: order.orderId,
        amount: String(order.amountPaise),
        name: gym?.orgName ?? "Gym",
        back,
      });
      setWatching(true);
      await WebBrowser.openAuthSessionAsync(`${PAY_PAGE_URL}#${page.toString()}`, back);
      await queryClient.invalidateQueries({ queryKey: ["my-invoices", orgId] });
      await queryClient.invalidateQueries({ queryKey: ["my-balance", orgId] });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusyId(null);
    }
  };

  const owed = balance.data?.balancePaise ?? 0;
  return (
    <Screen title="Payments" onRefresh={() => Promise.all([balance.refetch(), invoices.refetch()])}>
      <Card>
        <Heading>{owed > 0 ? "To pay" : owed < 0 ? "In credit" : "All paid"}</Heading>
        {balance.data ? (
          <Body>{formatPaise(Math.abs(owed))}</Body>
        ) : balance.isError ? (
          <ErrorText>{messageOf(balance.error)}</ErrorText>
        ) : (
          <Loading />
        )}
        {busyId === null && watching && <Muted>Checking for your payment…</Muted>}
      </Card>
      {error && <ErrorText>{error}</ErrorText>}
      <Heading>Invoices</Heading>
      {invoices.isError && <ErrorText>{messageOf(invoices.error)}</ErrorText>}
      {!invoices.data ? (
        <Loading />
      ) : invoices.data.length === 0 ? (
        <Muted>No invoices yet.</Muted>
      ) : (
        invoices.data.map((inv) => {
          const due = dueOf(inv);
          return (
            <Card key={inv.id}>
              <Heading>
                {inv.kind === "credit_note" ? "Credit note" : "Invoice"} {inv.number}
              </Heading>
              <Muted>
                {formatDate(inv.issueDate)}, {inv.lines.map((l) => l.description).join(", ")}
              </Muted>
              <Body>Total {formatPaise(inv.totalPaise)}</Body>
              {due > 0 ? (
                <>
                  <Body>
                    Due {formatPaise(due)} by {formatDate(inv.dueDate)}
                  </Body>
                  <Button
                    label={`Pay ${formatPaise(due)}`}
                    busy={busyId === inv.id}
                    disabled={busyId !== null}
                    onPress={() => void pay(inv.id)}
                  />
                </>
              ) : (
                inv.kind === "invoice" &&
                inv.status !== "void" && (
                  <Body>{inv.status === "paid" ? "Paid" : "Nothing due"}</Body>
                )
              )}
              {inv.status === "void" && <Muted>Cancelled</Muted>}
            </Card>
          );
        })
      )}
      <Muted>Online payments go through Razorpay.</Muted>
    </Screen>
  );
}
