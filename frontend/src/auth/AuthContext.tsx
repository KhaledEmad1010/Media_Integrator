import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setUnauthorizedHandler } from '../lib/api';
import { authApi, type User } from '../lib/endpoints';

// Who is signed in, shared by every page.
// The session itself is an httpOnly cookie the browser JavaScript cannot read,
// so "am I signed in?" is answered by asking the backend: GET /api/auth/me.
type AuthState = {
  user: User | null;
  checking: boolean; // true until the first /me answer arrives
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    authApi
      .me()
      .then(setUser)
      .catch(() => setUser(null)) // 401 = not signed in; network error = treat as signed out
      .finally(() => setChecking(false));

    // Any later 401 (cookie expired) signs the user out; ProtectedRoute then shows /login.
    setUnauthorizedHandler(() => setUser(null));
    return () => setUnauthorizedHandler(null);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setUser(await authApi.login({ email, password }));
  }, []);
  // Creates the account only. The user is NOT signed in: they log in next.
  const register = useCallback(async (email: string, password: string) => {
    await authApi.register({ email, password });
  }, []);
  const logout = useCallback(async () => {
    await authApi.logout().catch(() => undefined); // signing out locally must always work
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, checking, login, register, logout }), [user, checking, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
