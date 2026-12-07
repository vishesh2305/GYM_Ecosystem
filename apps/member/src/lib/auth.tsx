import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { gymStore, onSignedOut, session } from "./api";
import type { TokenPair } from "./session";

type Auth = {
  /** null while the saved sign-in is being read. */
  signedIn: boolean | null;
  orgId: string | null;
  signIn: (pair: TokenPair) => Promise<void>;
  signOut: () => Promise<void>;
  pickGym: (orgId: string | null) => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([session.load(), gymStore.get()]).then(([ok, org]) => {
      setOrgId(org);
      setSignedIn(ok);
    });
    return onSignedOut(() => {
      queryClient.clear();
      setSignedIn(false);
    });
  }, [queryClient]);

  const signIn = useCallback(async (pair: TokenPair) => {
    await session.signIn(pair);
    setSignedIn(true);
  }, []);
  const signOut = useCallback(async () => {
    await session.signOut();
    await gymStore.set(null);
    queryClient.clear();
    setOrgId(null);
    setSignedIn(false);
  }, [queryClient]);
  const pickGym = useCallback(async (id: string | null) => {
    await gymStore.set(id);
    setOrgId(id);
  }, []);
  const value = useMemo<Auth>(
    () => ({ signedIn, orgId, signIn, signOut, pickGym }),
    [signedIn, orgId, signIn, signOut, pickGym],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth outside AuthProvider");
  return auth;
}

/** The picked gym, inside the signed-in screens (they only show once one is picked). */
export function useOrgId(): string {
  const { orgId } = useAuth();
  if (!orgId) throw new Error("No gym picked");
  return orgId;
}
