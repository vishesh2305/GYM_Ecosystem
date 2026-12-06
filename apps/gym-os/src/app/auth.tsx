import { createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import {
  api,
  getSession,
  onSignedOut,
  routes,
  session as sessionClient,
  type SessionView,
} from "@/lib/api";
import { queryClient } from "@/lib/query";
import { readExpiry } from "@/lib/session";
import { FullPageLoading } from "./full-page";

type Auth = {
  session: SessionView;
  reload: () => Promise<SessionView>;
  signOut: (everywhere?: boolean) => Promise<void>;
};
const AuthContext = createContext<Auth | null>(null);
const signedOut: SessionView = { signedIn: false, mfa: false, expiresAt: null };

/** The session as the Worker sees it, refreshing first when the access token has (nearly) run out. */
async function loadSession(): Promise<SessionView> {
  const expiry = readExpiry(document.cookie);
  if (expiry !== null && expiry - Date.now() < 30_000) await sessionClient.refresh();
  return getSession().catch(() => signedOut);
}

/** Loads the session once at start, and again after each sign-in step. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionView | null>(null);

  const reload = useCallback(async () => {
    const next = await loadSession();
    setSession(next);
    return next;
  }, []);

  useEffect(() => {
    void loadSession().then(setSession);
    return onSignedOut(() => {
      queryClient.clear();
      setSession(signedOut);
    });
  }, []);

  const signOut = useCallback(
    async (everywhere = false) => {
      // The Worker clears the cookies even when the API says the session had already ended.
      await api(everywhere ? routes.signOutEverywhere : routes.signOut).catch(() => undefined);
      queryClient.clear();
      await reload();
    },
    [reload],
  );

  if (!session) return <FullPageLoading />;
  return <AuthContext value={{ session, reload, signOut }}>{children}</AuthContext>;
}

export function useAuth(): Auth {
  const auth = use(AuthContext);
  if (!auth) throw new Error("useAuth outside AuthProvider");
  return auth;
}

/** Signed in (and, for staff pages, past two-step verification), or off to the step that is missing. */
export function RequireAuth({ mfa = true, children }: { mfa?: boolean; children: ReactNode }) {
  const { session } = useAuth();
  const location = useLocation();
  const next = encodeURIComponent(location.pathname + location.search);
  if (!session.signedIn) return <Navigate to={`/sign-in?next=${next}`} replace />;
  if (mfa && !session.mfa) return <Navigate to={`/security?next=${next}`} replace />;
  return children;
}

/** Only same-site paths, so a crafted link cannot send someone elsewhere after sign-in. */
export function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/";
}
