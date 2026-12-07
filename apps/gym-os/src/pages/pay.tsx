import { useEffect, useState } from "react";
import { CenteredPage } from "@/app/full-page";
import { ErrorAlert } from "@/components/error-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPaise } from "@/lib/format";
import { readCheckout, type Checkout } from "@/lib/pay";

const CHECKOUT_JS = "https://checkout.razorpay.com/v1/checkout.js";

type RazorpayOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: "INR";
  name: string;
  handler: () => void;
  modal: { ondismiss: () => void };
};
declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open(): void };
  }
}

let loading: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_JS;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error("checkout did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

type State = "opening" | "open" | "paid" | "closed" | "failed";

function openCheckout(c: Checkout, setState: (s: State) => void) {
  setState("opening");
  loadCheckout()
    .then(() => {
      if (!window.Razorpay) throw new Error("checkout missing");
      new window.Razorpay({
        key: c.key,
        order_id: c.orderId,
        amount: c.amountPaise,
        currency: "INR",
        name: c.name,
        handler: () => {
          setState("paid");
          if (c.back) location.href = c.back;
        },
        modal: { ondismiss: () => setState("closed") },
      }).open();
      setState("open");
    })
    .catch(() => setState("failed"));
}

const isTestGateway = (c: Checkout) => c.key.endsWith("_fake");

/**
 * The member app's checkout (it opens this page in the phone's browser). The API learns about the payment
 * from Razorpay's webhook, not from this page, so the page only opens Razorpay and returns to the app.
 */
export function PayPage() {
  const [checkout] = useState<Checkout | null>(() => readCheckout(location.hash));
  const [state, setState] = useState<State>("opening");

  useEffect(() => {
    if (checkout && !isTestGateway(checkout)) openCheckout(checkout, setState);
  }, [checkout]);

  if (!checkout)
    return (
      <CenteredPage>
        <ErrorAlert message="This payment link is not complete. Go back to the app and tap Pay again." />
      </CenteredPage>
    );

  return (
    <CenteredPage>
      <Card>
        <CardHeader>
          <CardTitle>
            Pay {formatPaise(checkout.amountPaise)} to {checkout.name}
          </CardTitle>
          <CardDescription>
            {isTestGateway(checkout)
              ? "This server uses the test payment gateway: there is nothing to pay here."
              : state === "paid"
                ? "Payment done. It shows in the app in a moment."
                : state === "closed"
                  ? "The payment was not finished."
                  : state === "failed"
                    ? "Razorpay did not load. Check your connection."
                    : "Opening Razorpay…"}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {(state === "closed" || state === "failed") && (
            <Button onClick={() => openCheckout(checkout, setState)}>Try again</Button>
          )}
          {checkout.back && (
            <Button variant="outline" asChild>
              <a href={checkout.back}>Back to the app</a>
            </Button>
          )}
        </CardContent>
      </Card>
    </CenteredPage>
  );
}
