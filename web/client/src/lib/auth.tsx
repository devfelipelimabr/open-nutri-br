import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { api, type AuthUser } from './api';
import { useTheme } from './theme';

interface AuthContextValue {
  user: AuthUser | null;
  allowRegistration: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: api.me,
    staleTime: 60_000,
    retry: false,
  });

  const user = data?.user ?? null;

  const login = async (email: string, password: string) => {
    await api.login({ email, password });
    await qc.invalidateQueries();
    await refetch();
  };

  const register = async (name: string, email: string, password: string) => {
    await api.register({ name, email, password });
    await qc.invalidateQueries();
    await refetch();
  };

  const logout = async () => {
    await api.logout();
    qc.clear();
    await refetch();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        allowRegistration: data?.allowRegistration ?? true,
        loading: isLoading,
        login,
        register,
        logout,
        refresh: async () => {
          await refetch();
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  return ctx;
}

export function useSettings() {
  const { user } = useAuth();
  const { setPreference } = useTheme();
  const query = useQuery({
    queryKey: ['settings'],
    queryFn: api.getSettings,
    enabled: !!user,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (query.data?.settings?.theme) {
      setPreference(query.data.settings.theme);
    }
  }, [query.data?.settings?.theme, setPreference]);

  return query;
}
