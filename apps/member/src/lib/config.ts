/** Where the app finds the API and the payment page. Override in .env.local for local development. */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://gym-api-llyr.onrender.com";
export const PAY_PAGE_URL =
  process.env.EXPO_PUBLIC_PAY_PAGE_URL ?? "https://gym-os.gym-os-product.workers.dev/pay";
