'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { authService } from '@/lib/services';
import { setUnauthorizedHandler } from '@/lib/api';
import { disconnectSocket } from '@/lib/socket';
import { safeRedirectPath } from '@/lib/safeRedirect';
import { PROFILE_UPDATED_EVENT } from '@/lib/profileEvents';
import type { User } from '@/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (input: { email: string; password: string; rememberMe?: boolean }) => Promise<void>;
  register: (input: {
    name: string;
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
    role?: 'JOBSEEKER' | 'COMPANY';
  }) => Promise<void>;
  logout: () => Promise<void>;
  setUser: Dispatch<SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const AUTH_SNAP = 'quitin-auth-user';

function readAuthSnap(): User | null {
  try {
    const raw = sessionStorage.getItem(AUTH_SNAP);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function writeAuthSnap(user: User | null) {
  try {
    if (user) sessionStorage.setItem(AUTH_SNAP, JSON.stringify(user));
    else sessionStorage.removeItem(AUTH_SNAP);
  } catch {
    // The next /auth/me call still restores the session.
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    try {
      const { user: current } = await authService.me();
      setUser(current);
      writeAuthSnap(current);
    } catch {
      setUser(null);
      writeAuthSnap(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const snap = readAuthSnap();
    if (snap) {
      setUser(snap);
      setLoading(false);
    }
    void refresh();
  }, [refresh]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      disconnectSocket();
      setUser(null);
      writeAuthSnap(null);
      const redirect = safeRedirectPath(`${pathname}${typeof window !== 'undefined' ? window.location.search : ''}`);
      router.replace(`/login?redirect=${encodeURIComponent(redirect)}`);
    });
    return () => setUnauthorizedHandler(null);
  }, [pathname, router]);

  // Keep global auth user in sync with profile image/profile updates dispatched
  // by any editing component, without polling.
  useEffect(() => {
    function onProfileUpdated() {
      void refresh();
      router.refresh();
    }
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
  }, [refresh, router]);

  const login = useCallback<AuthContextValue['login']>(
    async (input) => {
      const { user: loggedIn } = await authService.login(input);
      setUser(loggedIn);
      writeAuthSnap(loggedIn);
    },
    [],
  );

  const register = useCallback<AuthContextValue['register']>(
    async (input) => {
      const { user: created } = await authService.register(input);
      setUser(created);
      writeAuthSnap(created);
    },
    [],
  );

  const logout = useCallback(async () => {
    await authService.logout();
    disconnectSocket();
    setUser(null);
    writeAuthSnap(null);
    router.push('/login');
  }, [router]);

  const setUserAndSnap = useCallback<Dispatch<SetStateAction<User | null>>>((value) => {
    setUser((current) => {
      const next = typeof value === 'function' ? value(current) : value;
      writeAuthSnap(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ user, loading, refresh, login, register, logout, setUser: setUserAndSnap }),
    [user, loading, refresh, login, register, logout, setUserAndSnap],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
