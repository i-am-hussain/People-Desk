import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LoginInput } from "@ems/shared";
import { apiGet, apiPost, UNAUTHORIZED_EVENT } from "../lib/api";
import type { UserAccount } from "../types";

interface AuthContextValue {
  user: UserAccount | null;
  loading: boolean;
  /** Message shown on the sign-in page after a session ends unexpectedly. */
  sessionMessage: string | null;
  login: (input: LoginInput) => Promise<UserAccount>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (user: UserAccount | null) => void;
  clearSessionMessage: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await apiGet<{ user: UserAccount }>("/auth/me", undefined, { skipAuthEvent: true });
      setUser(response.data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const handleUnauthorized = (event: Event) => {
      const detail = (event as CustomEvent<{ code?: string; message?: string }>).detail;
      setUser((current) => {
        if (current) {
          const code = detail?.code;
          let message = "Your session has ended. Sign in again.";
          if (code === "ACCOUNT_DISABLED") message = "Your account has been disabled. Contact an administrator.";
          else if (code === "SESSION_EXPIRED") message = "Your session expired. Sign in again.";
          else if (detail?.message) message = detail.message;
          setSessionMessage(message);
        }
        return null;
      });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const response = await apiPost<{ user: UserAccount }>("/auth/login", input, { skipAuthEvent: true });
    setUser(response.data.user);
    setSessionMessage(null);
    return response.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiPost("/auth/logout", undefined, { skipAuthEvent: true });
    } catch {
      // Signing out locally is still correct if the server is unreachable.
    }
    setUser(null);
    setSessionMessage(null);
  }, []);

  const clearSessionMessage = useCallback(() => setSessionMessage(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, sessionMessage, login, logout, refresh, setUser, clearSessionMessage }),
    [user, loading, sessionMessage, login, logout, refresh, clearSessionMessage],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
