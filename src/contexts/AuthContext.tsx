import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  hasDriveAccessToken,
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
  driveConnected: boolean;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  profile: null,
  loading: true,
  driveConnected: false,
  loginWithGoogle: async () => {},
  logout: async () => {},
  refreshProfile: async () => {},
  setProfile: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [driveConnected, setDriveConnected] = useState(false);
  const { setTheme } = useTheme();

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) {
      setProfile(null);
      return;
    }
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      setProfile(data.user);
      if (data.user.theme === 'dark' || data.user.theme === 'light') {
        setTheme(data.user.theme);
      }
    } catch {
      setProfile(null);
    }
  }, [setTheme]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setDriveConnected(hasDriveAccessToken());
      if (user) {
        await refreshProfile();
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshProfile]);

  const loginWithGoogle = async () => {
    const result = await signInWithGoogle();
    setDriveConnected(Boolean(result.driveAccessToken));
    await refreshProfile();
  };

  const logout = async () => {
    await signOutUser();
    setDriveConnected(false);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        driveConnected,
        loginWithGoogle,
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
