import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { CURRENT_TERMS_VERSION } from '../data/legal.ts';
import { auth, googleProvider } from '../lib/firebase.ts';
import {
  fetchExistingAccount,
  fetchExistingProfile,
  saveUserWithUsername,
  updateUserDisplayName,
  updateUserMpesaPhone,
  type UserAccountRecord,
} from '../lib/statsService.ts';
import { isValidMpesaPhone, isValidUsername } from '../lib/validation.ts';
import type { LeaderboardEntry } from '../types/game.ts';

interface AuthContextValue {
  user: User | null;
  profile: LeaderboardEntry | null;
  account: UserAccountRecord | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  needsUsername: boolean;
  needsMpesaPhone: boolean;
  needsLegalConsent: boolean;
  needsOnboarding: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: (next?: LeaderboardEntry | null) => void;
  completeOnboarding: (params: {
    username: string;
    mpesaPhone: string;
    acceptedLegal: boolean;
  }) => Promise<void>;
  updateMpesaPhone: (phone: string) => Promise<string>;
  renamePlayer: (name: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<LeaderboardEntry | null>(null);
  const [account, setAccount] = useState<UserAccountRecord | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (nextUser) {
        try {
          const [existingProfile, existingAccount] = await Promise.all([
            fetchExistingProfile(nextUser.uid),
            fetchExistingAccount(nextUser.uid),
          ]);
          setProfile(existingProfile);
          setAccount(existingAccount);
        } catch (err) {
          console.error('Failed to load existing profile:', err);
          setProfile(null);
          setAccount(null);
        }
      } else {
        setProfile(null);
        setAccount(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await fbSignOut(auth);
  }, []);

  const refreshProfile = useCallback((next?: LeaderboardEntry | null) => {
    if (next) setProfile(next);
  }, []);

  const completeOnboarding = useCallback(
    async ({
      username,
      mpesaPhone,
      acceptedLegal,
    }: {
      username: string;
      mpesaPhone: string;
      acceptedLegal: boolean;
    }) => {
      if (!user) throw new Error('You must sign in first.');
      if (!user.email) throw new Error('Your Google account must have a verified email.');
      const saved = await saveUserWithUsername({
        uid: user.uid,
        email: user.email,
        username,
        mpesaPhone,
        acceptedLegal,
      });
      setProfile(saved.profile);
      setAccount(saved.account);
    },
    [user],
  );

  const updateMpesaPhone = useCallback(
    async (phone: string) => {
      if (!user) throw new Error('Sign in required.');
      const normalized = await updateUserMpesaPhone(user.uid, phone);
      setAccount((prev) => (prev ? { ...prev, mpesaPhone: normalized } : prev));
      return normalized;
    },
    [user],
  );

  const renamePlayer = useCallback(
    async (name: string) => {
      if (!user || !user.email) return;
      const updated = await updateUserDisplayName(user.uid, user.email, name);
      setProfile((prev) => (prev ? { ...prev, displayName: updated } : prev));
      setAccount((prev) => (prev ? { ...prev, displayName: updated } : prev));
    },
    [user],
  );

  const needsUsername = Boolean(user) && (!profile || !isValidUsername(profile.displayName));
  const needsMpesaPhone = Boolean(user) && !isValidMpesaPhone(account?.mpesaPhone);
  const needsLegalConsent =
    Boolean(user) &&
    !(
      account?.ageConfirmed18Plus === true &&
      account?.termsAccepted === true &&
      account?.privacyAccepted === true &&
      account?.termsVersion === CURRENT_TERMS_VERSION
    );
  const needsOnboarding = needsUsername || needsMpesaPhone || needsLegalConsent;

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        account,
        authReady,
        signingIn,
        authError,
        needsUsername,
        needsMpesaPhone,
        needsLegalConsent,
        needsOnboarding,
        signInWithGoogle,
        signOut,
        refreshProfile,
        completeOnboarding,
        updateMpesaPhone,
        renamePlayer,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
