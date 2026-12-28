import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { decodeJwt, tokenStore } from "@/lib/tokens";
import type { Permission, TokenResponse, User } from "@/lib/types";

interface AuthState {
  isAuthenticated: boolean;
  user: User | undefined;
  username: string | undefined;
  authorities: string[];
  /** Signed in as a shared, read-only demo account. */
  isDemo: boolean;
  can: (p: Permission) => boolean;
  hasRole: (r: string) => boolean;
  login: (username: string, password: string) => Promise<void>;
  loginDemo: (username: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const tokens = useSyncExternalStore(tokenStore.subscribe, tokenStore.get);
  const claims = useMemo(() => (tokens ? decodeJwt(tokens.accessToken) : null), [tokens]);

  const me = useQuery({ queryKey: ["me"], queryFn: api.me, enabled: Boolean(tokens), staleTime: 60_000 });

  const start = useCallback(
    (t: TokenResponse) => {
      qc.clear();
      tokenStore.set({ accessToken: t.accessToken, refreshToken: t.refreshToken });
    },
    [qc],
  );
  const login = useCallback(
    async (username: string, password: string) => start(await api.login(username, password)),
    [start],
  );
  const loginDemo = useCallback(async (username: string) => start(await api.demoLogin(username)), [start]);

  const logout = useCallback(async () => {
    const t = tokenStore.get();
    if (t) await api.logout(t.refreshToken).catch(() => undefined); // revoke server-side, best effort
    tokenStore.set(null);
    qc.clear();
  }, [qc]);

  const value = useMemo<AuthState>(() => {
    const authorities = claims?.authorities ?? [];
    return {
      isAuthenticated: Boolean(tokens),
      user: me.data,
      username: claims?.username,
      authorities,
      isDemo: authorities.includes("DEMO"),
      can: (p) => authorities.includes(p),
      hasRole: (r) => authorities.includes(`ROLE_${r}`),
      login,
      loginDemo,
      logout,
    };
  }, [tokens, claims, me.data, login, loginDemo, logout]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
