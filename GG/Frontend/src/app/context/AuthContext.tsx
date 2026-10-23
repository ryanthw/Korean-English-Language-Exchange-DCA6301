import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { logoutApi, meApi } from '@/api/authApi';
import { AUTH_EXPIRED_EVENT } from '@/api/http';

// First-paint hint only. The server session (GET /api/auth/me) decides who is logged in.
const STORAGE_KEY = 'lm_userId';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

type AuthContextValue = {
  userId: string | null;
  status: AuthStatus;
  /** True after the server rejected an expired or deleted session. */
  sessionExpired: boolean;
  setUserId: (id: string | null) => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [userId, setUserIdState] = useState<string | null>(() => {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage.getItem(STORAGE_KEY);
  });
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [sessionExpired, setSessionExpired] = useState(false);

  const setUserId = useCallback((id: string | null) => {
    setUserIdState(id);
    setStatus(id ? 'authenticated' : 'anonymous');
    if (id) setSessionExpired(false);
    if (typeof sessionStorage === 'undefined') return;
    if (id) sessionStorage.setItem(STORAGE_KEY, id);
    else sessionStorage.removeItem(STORAGE_KEY);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const checkSession = () =>
      meApi()
        .then((me) => {
          if (!cancelled) setUserId(String(me.id));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const httpStatus = (err as { response?: { status?: number } })?.response?.status;
          if (httpStatus === 401) {
            setUserId(null);
          } else {
            // Server unreachable: keep the stored hint so the app behaves as before.
            setStatus(sessionStorage.getItem(STORAGE_KEY) ? 'authenticated' : 'anonymous');
          }
        });
    checkSession();
    // The cookie is shared by all tabs: if another tab logged in as someone else or logged
    // out, pick that up when this tab is shown again instead of failing with 403s.
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkSession();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [setUserId]);

  useEffect(() => {
    const onExpired = () => {
      // Only a user who was logged in can have an expired session.
      if (sessionStorage.getItem(STORAGE_KEY)) setSessionExpired(true);
      setUserId(null);
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [setUserId]);

  const logout = useCallback(async () => {
    // Wait for the server: a late logout response could otherwise clear the cookie of a new login.
    await logoutApi().catch(() => {});
    setUserId(null);
  }, [setUserId]);

  const value = useMemo(
    () => ({ userId, status, sessionExpired, setUserId, logout }),
    [userId, status, sessionExpired, setUserId, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
