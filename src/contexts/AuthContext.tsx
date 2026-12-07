import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  hasDriveAccessToken,
  isFirebaseConfigured,
  linkAnonymousToGoogle,
  signInAnonymouslyUser,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useTheme } from './ThemeContext';
import type { UserProfile } from '../shared/types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  profileError: string;
  driveConnected: boolean;
  isAnonymous: boolean;
  loginWithGoogle: () => Promise<void>;
  loginAnonymously: () => Promise<void>;
  upgradeWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  profile: null,
  loading: true,
  profileError: '',
  driveConnected: false,
  isAnonymous: false,
  loginWithGoogle: async () => {},
  loginAnonymously: async () => {},
  upgradeWithGoogle: async () => {},
  logout: async () => {},
  refreshProfile: async () => {},
  setProfile: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [driveConnected, setDriveConnected] = useState(false);
  const { theme, setTheme } = useTheme();
  const syncedUidRef = React.useRef<string | null>(null);

  const refreshProfile = useCallback(async () => {
    if (!auth?.currentUser) {
      syncedUidRef.current = null;
      setProfile(null);
      setProfileError('');
      return;
    }
    setProfileError('');
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      setProfile(data.user);
      if (syncedUidRef.current !== data.user.uid) {
        syncedUidRef.current = data.user.uid;
        if (data.user.theme === 'dark' || data.user.theme === 'light') {
          setTheme(data.user.theme);
        }
      }
    } catch (err: any) {
      setProfile(null);
      const raw = String(err?.message || '');
      if (raw.toLowerCase().includes('offline') || raw.toLowerCase().includes('unavailable')) {
        setProfileError(
          'Unable to reach Cloud Firestore. Check your connection or Firebase database configuration, then retry.',
        );
      } else {
        setProfileError(raw || 'Unable to load your Aqua Community profile.');
      }
    }
  }, [setTheme]);

  useEffect(() => {
    if (!profile || syncedUidRef.current !== profile.uid) return;
    if (profile.theme === theme) return;

    setProfile((prev) => (prev ? { ...prev, theme } : prev));
    apiFetch<{ theme: 'light' | 'dark' }>('/api/settings/theme', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    }).catch(() => {});
  }, [theme, profile]);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setDriveConnected(hasDriveAccessToken());
      if (user) {
        await refreshProfile();
      } else {
        syncedUidRef.current = null;
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshProfile]);

  useEffect(() => {
    if (!profileError || !firebaseUser) return;
    const handleOnline = () => {
      void refreshProfile();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [profileError, firebaseUser, refreshProfile]);

  const loginWithGoogle = async () => {
    const result = await signInWithGoogle();
    setFirebaseUser(result.user);
    setDriveConnected(Boolean(result.driveAccessToken));
    await refreshProfile();
  };

  const loginAnonymously = async () => {
    const result = await signInAnonymouslyUser();
    setFirebaseUser(result.user);
    setDriveConnected(false);
    await refreshProfile();
  };

  const upgradeWithGoogle = async () => {
    const result = await linkAnonymousToGoogle();
    setFirebaseUser(result.user);
    setDriveConnected(Boolean(result.driveAccessToken));
    await refreshProfile();
  };

  const logout = async () => {
    await signOutUser();
    setDriveConnected(false);
    setProfile(null);
  };

  const isAnonymous = Boolean(profile?.isAnonymous ?? firebaseUser?.isAnonymous);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        profileError,
        driveConnected,
        isAnonymous,
        loginWithGoogle,
        loginAnonymously,
        upgradeWithGoogle,
        logout,
        refreshProfile,
        setProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
