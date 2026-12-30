import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, TOKEN_KEY } from '../api/client';

export type UserRole = 'super_admin' | 'admin' | 'resident' | 'gatekeeper';

export interface User {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  unitId: number | null;
  flatNumber?: string | null;
  avatarUrl?: string | null;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  switchDemoRole: (role: UserRole) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('societymitra_user');
    return saved ? (JSON.parse(saved) as User) : null;
  });
  const [loading, setLoading] = useState(true);

  const persist = (token: string, nextUser: User) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem('societymitra_user', JSON.stringify(nextUser));
    setUser(nextUser);
  };

  const refreshUser = async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get<{ user: User }>('/auth/me');
      localStorage.setItem('societymitra_user', JSON.stringify(data.user));
      setUser(data.user);
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem('societymitra_user');
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, password: string): Promise<User> => {
    const { data } = await api.post<{ token: string; user: User }>('/auth/login', {
      email,
      password,
    });
    persist(data.token, data.user);
    return data.user;
  };

  const switchDemoRole = async (role: UserRole): Promise<User> => {
    const { data } = await api.post<{ token: string; user: User }>('/auth/demo-switch', {
      role,
    });
    persist(data.token, data.user);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem('societymitra_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, switchDemoRole, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
