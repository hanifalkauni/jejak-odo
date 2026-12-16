'use client';

import type { LoginInput, RegisterInput } from '@jejakodo/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiClientError,
  authApi,
  profileApi,
  refreshSessionToken,
  setAccessToken,
  setOnUnauthorized,
} from '@/lib/api-client';
import { ThemeProvider } from '@/components/providers/theme-provider';
import type { UserProfileDto } from '@/lib/types';

interface AuthContextValue {
  user: UserProfileDto | null;
  isHydrating: boolean;
  login: (input: LoginInput) => Promise<UserProfileDto>;
  register: (input: RegisterInput) => Promise<UserProfileDto>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserProfileDto | null>;
  setUser: (user: UserProfileDto | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof ApiClientError && error.statusCode >= 400 && error.statusCode < 500) {
            return false;
          }
          return failureCount < 1;
        },
      },
    },
  });
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  const [user, setUser] = useState<UserProfileDto | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);

  const clearSessionState = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setOnUnauthorized(clearSessionState);
    return () => setOnUnauthorized(null);
  }, [clearSessionState]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await refreshSessionToken();
        if (!token) {
          if (active) setUser(null);
          return;
        }
        const profile = await profileApi.getMe();
        if (active) setUser(profile);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsHydrating(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (input: LoginInput): Promise<UserProfileDto> => {
      await authApi.login(input);
      queryClient.clear();
      const profile = await profileApi.getMe();
      setUser(profile);
      return profile;
    },
    [queryClient],
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<UserProfileDto> => {
      await authApi.register(input);
      queryClient.clear();
      const profile = await profileApi.getMe();
      setUser(profile);
      return profile;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    await authApi.logout();
    clearSessionState();
  }, [clearSessionState]);

  const refreshUser = useCallback(async (): Promise<UserProfileDto | null> => {
    try {
      const profile = await profileApi.getMe();
      setUser(profile);
      return profile;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isHydrating,
      login,
      register,
      logout,
      refreshUser,
      setUser,
    }),
    [user, isHydrating, login, register, logout, refreshUser],
  );

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus dipanggil di dalam <AppProviders>.');
  }
  return ctx;
}
