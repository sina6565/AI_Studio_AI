import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import api from '../services/api';

interface AuthContextValue {
  authenticated: boolean;
  signIn: () => void;
  signOut: () => Promise<void>;
  deleteAccount: (password?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  authenticated: false,
  signIn: () => undefined,
  signOut: async () => undefined,
  deleteAccount: async () => undefined,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authenticated, setAuthenticated] = useState(api.isAuthenticated());

  const signIn = useCallback(() => setAuthenticated(true), []);

  // A saved session the server no longer accepts sends the user back to sign-in.
  useEffect(() => api.onUnauthorized?.(() => setAuthenticated(false)), []);

  const signOut = useCallback(async () => {
    await api.logout();
    setAuthenticated(false);
  }, []);

  const deleteAccount = useCallback(async (password?: string) => {
    await api.deleteAccount(password);
    setAuthenticated(false);
  }, []);

  const value = useMemo(
    () => ({ authenticated, signIn, signOut, deleteAccount }),
    [authenticated, signIn, signOut, deleteAccount],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
