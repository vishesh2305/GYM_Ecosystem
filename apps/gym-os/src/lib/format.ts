const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

/** Amounts are integer paise (₹1 = 100 paise). */
export const formatPaise = (paise: number) => rupees.format(paise / 100);

const counts = new Intl.NumberFormat("en-IN");
export const formatCount = (n: number) => counts.format(n);
