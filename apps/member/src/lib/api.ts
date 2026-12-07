import { ApiError, createClient, routes } from "@gym/contracts";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { API_URL } from "./config";
import { createSession, type Store } from "./session";

export { ApiError, routes };

/** Secure storage on phones. The web build is for development only: it keeps tokens in localStorage. */
export const storeFor = (key: string): Store =>
  Platform.OS === "web"
    ? {
        get: async () => localStorage.getItem(key),
        set: async (v) =>
          v === null ? localStorage.removeItem(key) : localStorage.setItem(key, v),
      }
    : {
        get: () => SecureStore.getItemAsync(key),
        set: (v) =>
          v === null ? SecureStore.deleteItemAsync(key) : SecureStore.setItemAsync(key, v),
      };

/** The gym the member picked (they can belong to several). */
export const gymStore = storeFor("gym.org");

const signedOutListeners = new Set<() => void>();
export function onSignedOut(listener: () => void) {
  signedOutListeners.add(listener);
  return () => void signedOutListeners.delete(listener);
}

export const session = createSession({
  baseUrl: API_URL,
  fetch: (input, init) => fetch(input, init),
  store: storeFor("gym.session"),
  now: () => Date.now(),
  onSignedOut: () => signedOutListeners.forEach((listener) => listener()),
});

/** The typed API client: contracts check every answer; the session adds and refreshes the token. */
export const api = createClient({
  baseUrl: API_URL,
  fetch: (input, init) => session.fetch(String(input), init),
});

/** Sign-in calls go without a token. */
export const publicApi = createClient({ baseUrl: API_URL });

/** A message for people: the API's explanation when there is one. */
export function messageOf(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return "Too many tries. Please wait a minute and try again.";
    const fields = error.problem?.errors?.map((e) => e.message);
    if (fields?.length) return fields.join(". ");
    return error.message;
  }
  return "Something went wrong. Please check your connection and try again.";
}
