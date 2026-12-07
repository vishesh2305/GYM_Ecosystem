/** The checkout page the member app opens (/pay#key=…&order=…&amount=…&name=…&back=…). */
export type Checkout = {
  key: string;
  orderId: string;
  amountPaise: number;
  name: string;
  /** Where to send the member after paying, or null when it is not the app. */
  back: string | null;
};

/** The member app's own links: its scheme, Expo Go during testing, and the web build on this computer. */
function appLink(url: string | null): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (["gymmember:", "exp:", "exps:"].includes(parsed.protocol)) return url;
  if (parsed.protocol === "http:" && parsed.hostname === "localhost") return url;
  return null;
}

export function readCheckout(hash: string): Checkout | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const key = p.get("key") ?? "";
  const orderId = p.get("order") ?? "";
  const amount = p.get("amount") ?? "";
  if (!/^rzp_(test|live)_\w+$/.test(key) || !/^\w+$/.test(orderId) || !/^[1-9]\d*$/.test(amount))
    return null;
  return {
    key,
    orderId,
    amountPaise: Number(amount),
    name: (p.get("name") ?? "").slice(0, 80) || "Gym",
    back: appLink(p.get("back")),
  };
}
