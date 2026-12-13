'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onIdTokenChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { getFirebaseAnalytics, getFirebaseAuth } from '@/lib/firebase';
import { apiClient, type UserProfile } from '@/lib/api-client';

export type UserRole = 'public_user' | 'admin' | 'super_admin';

interface AuthContextValue {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  role: UserRole;
  loading: boolean;
  profileError: string | null;
  refreshProfile: () => Promise<UserProfile | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  role: 'public_user',
  loading: true,
  profileError: null,
  refreshProfile: async () => null,
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (fbUser: FirebaseUser | null): Promise<UserProfile | null> => {
    if (!fbUser) {
      setProfile(null);
      setProfileError(null);
      return null;
    }
    try {
      const token = await fbUser.getIdToken();
      const me = await apiClient.users.getMe(token);
      setProfile(me);
      setProfileError(null);
      return me;
    } catch (err) {
      setProfile(null);
      setProfileError(err instanceof Error ? err.message : 'Unable to verify account role with backend.');
      return null;
    }
  }, []);

  useEffect(() => {
    void getFirebaseAnalytics();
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
    <AuthContext.Provider value={{ user, profile, role, loading, profileError, refreshProfile, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
