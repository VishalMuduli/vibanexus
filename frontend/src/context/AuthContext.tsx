'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onIdTokenChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { getFirebaseAuth } from '@/lib/firebase';
import { apiClient, type UserProfile } from '@/lib/api-client';

export type UserRole = 'public_user' | 'admin' | 'super_admin';

interface AuthContextValue {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  role: UserRole;
  loading: boolean;
  refreshProfile: () => Promise<UserProfile | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  role: 'public_user',
  loading: true,
  refreshProfile: async () => null,
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (fbUser: FirebaseUser | null): Promise<UserProfile | null> => {
    if (!fbUser) {
      setProfile(null);
      return null;
    }
    try {
      const token = await fbUser.getIdToken();
      const me = await apiClient.users.getMe(token);
      setProfile(me);
      return me;
    } catch {
      setProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return;
    }
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      setUser(fbUser);
      await loadProfile(fbUser);
      setLoading(false);
    });
    return () => unsub();
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    const auth = getFirebaseAuth();
    const current = auth?.currentUser || user;
    if (current) {
      await current.reload();
      await current.getIdToken(true);
      setUser(current);
      return loadProfile(current);
    }
    return null;
  }, [loadProfile, user]);

  const logout = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth) {
      await signOut(auth);
    }
    setUser(null);
    setProfile(null);
    router.push('/');
  }, [router]);

  const role: UserRole = profile?.role || 'public_user';

  return (
    <AuthContext.Provider value={{ user, profile, role, loading, refreshProfile, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
