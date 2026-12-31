import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../firebase/config';
import { ensureWorkspaceAndProfile, updateUserProfileDoc } from '../firebase/store';

export type UserRole = 'super_admin' | 'admin' | 'resident' | 'gatekeeper';

export interface User {
  id: number;
  uid?: string;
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
  authReady: boolean;
  loginWithGoogle: () => Promise<User>;
  login: (email: string, password: string) => Promise<User>;
  switchDemoRole: (role: UserRole) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function formatAuthError(err: unknown): Error & { code?: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  let message = err instanceof Error ? err.message : 'Google sign-in failed. Please try again.';
  if (code === 'auth/popup-closed-by-user') {
    message = 'Google sign-in popup was closed before finishing. Please try again and complete sign-in in the popup window.';
  } else if (code === 'auth/cancelled-popup-request') {
    message = 'Sign-in was interrupted by another click. Please click Continue with Google once.';
  } else if (code === 'auth/popup-blocked') {
    message = 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
  } else if (code === 'auth/unauthorized-domain') {
    message = `This domain (${window.location.hostname}) is not authorized for Google Sign-In in Firebase Console.`;
  } else if (code === 'auth/network-request-failed') {
    message = 'Network error during Google sign-in. Please check your connection and try again.';
  }
  const wrapped = new Error(message) as Error & { code?: string };
  if (code) wrapped.code = code;
  return wrapped;
}

function toAppUser(profile: {
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  activeViewRole: UserRole;
  unitId: number | null;
  flatNumber: string | null;
  avatarUrl: string | null;
}): User {
  const effectiveRole = profile.activeViewRole || profile.role;
  return {
    id: 1,
    uid: profile.uid,
    email: profile.email,
    name: profile.name,
    phone: profile.phone,
    role: effectiveRole,
    unitId: effectiveRole === 'resident' ? profile.unitId ?? 2 : null,
    flatNumber: effectiveRole === 'resident' ? profile.flatNumber ?? 'A-102' : null,
    avatarUrl: profile.avatarUrl,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const popupPromiseRef = useRef<Promise<User> | null>(null);

  const syncFirebaseUser = async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      setUser(null);
      setLoading(false);
      setAuthReady(true);
      return null;
    }
    try {
      const { profile } = await ensureWorkspaceAndProfile(fbUser);
      const next = toAppUser(profile);
      setUser(next);
      return next;
    } catch (err) {
      console.error('Failed to initialize workspace profile:', err);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
      setAuthReady(true);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setLoading(false);
        setAuthReady(true);
        return;
      }
      await syncFirebaseUser();
    });
    return unsubscribe;
  }, []);

  const refreshUser = async () => {
    await syncFirebaseUser();
  };

  const loginWithGoogle = async (): Promise<User> => {
    if (popupPromiseRef.current) return popupPromiseRef.current;
    const run = (async () => {
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        const { profile } = await ensureWorkspaceAndProfile(cred.user);
        const next = toAppUser(profile);
        setUser(next);
        return next;
      } catch (err) {
        throw formatAuthError(err);
      } finally {
        popupPromiseRef.current = null;
      }
    })();
    popupPromiseRef.current = run;
    return run;
  };

  const login = async (_email: string, _password: string): Promise<User> => {
    return loginWithGoogle();
  };

  const switchDemoRole = async (role: UserRole): Promise<User> => {
    let fbUser = auth.currentUser;
    if (!fbUser) {
      await loginWithGoogle();
      fbUser = auth.currentUser;
      if (!fbUser) throw new Error('Please sign in with Google to continue.');
    }
    const { profile } = await ensureWorkspaceAndProfile(fbUser);
    await updateUserProfileDoc({ activeViewRole: role });
    const next = toAppUser({ ...profile, activeViewRole: role });
    setUser(next);
    return next;
  };

  const logout = async () => {
    await signOut(auth);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, authReady, loginWithGoogle, login, switchDemoRole, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
