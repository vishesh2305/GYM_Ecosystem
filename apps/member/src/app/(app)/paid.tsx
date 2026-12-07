import { Redirect } from "expo-router";

/** The checkout page sends members back here (gymmember://paid); Payments shows the result. */
export default function Paid() {
  return <Redirect href="/payments" />;
}
