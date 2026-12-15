import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { api, setMemorySessionToken, type ActiveTenant, type AuthMeResponse, type AuthUser } from './api';
import { extractOAuthExchangeCodeFromHash } from './tenantContext';
import { useTheme } from './theme';

let initialOAuthExchangePromise: Promise<void> | null = null;

function consumeInitialOAuthExchange(): Promise<void> | null {
  if (typeof window === 'undefined') return null;
  if (initialOAuthExchangePromise) return initialOAuthExchangePromise;

  const { code, cleanHash } = extractOAuthExchangeCodeFromHash(window.location.hash);
  if (!code) return null;

  const nextUrl = `${window.location.pathname}${window.location.search}${cleanHash}`;
  window.history.replaceState(null, '', nextUrl);

  initialOAuthExchangePromise = api
    .googleExchange(code)
    .then((exchanged) => {
      setMemorySessionToken(exchanged.sessionToken);
    })
    .catch(() => {
      // Se o código expirou, /api/auth/me ainda validará o cookie HttpOnly gravado no callback.
    })
    .finally(() => {
      initialOAuthExchangePromise = null;
    });

  return initialOAuthExchangePromise;
}

interface AuthContextValue {
  user: AuthUser | null;
  allowRegistration: boolean;
  googleAuthEnabled: boolean;
  googleCallbackUrl: string;
  baseDomain: string | null;
  tenant: ActiveTenant | null;
  tenantMismatch: boolean;
  userTenantUrl: string | null;
  lgpd: AuthMeResponse['lgpd'] | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (params: {
    name: string;
    email: string;
    password: string;
    subdomain?: string;
    clinicName?: string;
    acceptedPrivacy?: boolean;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      const pending = consumeInitialOAuthExchange();
      if (pending) await pending;
      return api.me();
    },
    staleTime: 60_000,
    retry: false,
  });

  const user = data?.user ?? null;

  const login = async (email: string, password: string) => {
    const res = await api.login({ email, password });
    if (res.sessionToken) setMemorySessionToken(res.sessionToken);
    await qc.invalidateQueries();
    await refetch();
  };

  const register = async (params: {
    name: string;
    email: string;
    password: string;
    subdomain?: string;
    clinicName?: string;
    acceptedPrivacy?: boolean;
  }) => {
    const res = await api.register(params);
    if (res.sessionToken) setMemorySessionToken(res.sessionToken);
    await qc.invalidateQueries();
    await refetch();
  };

  const logout = async () => {
    try {
      await api.logout();
    } finally {
      setMemorySessionToken(null);
      qc.clear();
      await refetch();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        allowRegistration: data?.allowRegistration ?? true,
        googleAuthEnabled: data?.googleAuthEnabled ?? false,
        googleCallbackUrl: data?.googleCallbackUrl ?? '',
        baseDomain: data?.baseDomain ?? null,
        tenant: data?.tenant ?? null,
        tenantMismatch: data?.tenantMismatch ?? false,
        userTenantUrl: data?.userTenantUrl ?? null,
        lgpd: data?.lgpd ?? null,
        loading: isLoading,
        login,
        register,
        logout,
        refresh: async () => {
          await qc.invalidateQueries({ queryKey: ['auth', 'me'] });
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
  const { user, tenantMismatch } = useAuth();
  const { setPreference } = useTheme();
  const query = useQuery({
    queryKey: ['settings'],
    queryFn: api.getSettings,
    enabled: !!user && !tenantMismatch,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (query.data?.settings?.theme) {
      setPreference(query.data.settings.theme);
    }
  }, [query.data?.settings?.theme, setPreference]);

  return query;
}
