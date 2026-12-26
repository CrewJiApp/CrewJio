// Sign-in state and the signed-in user's profile.
// Real mode: Supabase Auth (Apple, Google, phone code, email code). Demo mode (no Supabase keys):
// any sign-in button signs in a local demo user so the app can be tried without a backend.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseOfflineSession, type OfflineSession, type Profile } from '@crewjio/shared';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { allowPreview, NOT_SET_UP_MESSAGE } from '@/lib/config';
import { backend, clearDemoData, clearRosterCache } from '@/lib/backend';
import { turnOffNotifications } from '@/lib/notifications';
import { clearDemoSocial } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';

WebBrowser.maybeCompleteAuthSession();

export type AuthStatus = 'loading' | 'signed_out' | 'signed_in';

export interface AuthUser {
  id: string;
  /** Name from Apple or Google, used to prefill onboarding. */
  suggestedName: string;
}

export type OtpChannel = { phone: string } | { email: string };

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  /** Null until onboarding is finished. */
  profile: Profile | null;
  demo: boolean;
  signInWithApple(): Promise<void>;
  signInWithGoogle(): Promise<void>;
  sendCode(to: OtpChannel): Promise<void>;
  verifyCode(to: OtpChannel, code: string): Promise<void>;
  /** Demo mode only: sign in as the local demo user. */
  signInDemo(): Promise<void>;
  signOut(): Promise<void>;
  /** Permanently deletes the account and everything in it, then signs out. */
  deleteAccount(): Promise<void>;
  saveProfile(profile: Profile): Promise<void>;
}

const DEMO_USER_KEY = 'crewjio.demo.user';
// Who is signed in, kept so the tools that need no internet still open without a connection. No token in it.
const OFFLINE_KEY = 'crewjio.offline.session.v1';

async function readOfflineSession(): Promise<OfflineSession | null> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_KEY);
    return raw ? parseOfflineSession(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeOfflineSession(user: AuthUser, profile: Profile | null) {
  AsyncStorage.setItem(OFFLINE_KEY, JSON.stringify({ user: { id: user.id, suggestedName: user.suggestedName }, profile })).catch(() => {});
}

const DEMO_USER: AuthUser = { id: '00000000-0000-4000-8000-00000000d3a0', suggestedName: '' };

/** Thrown when the user backs out of a sign-in sheet. Callers ignore it. */
export class SignInCancelled extends Error {}

const AuthContext = createContext<AuthState | null>(null);

function nameFromMetadata(meta: Record<string, unknown> | undefined): string {
  const v = meta?.full_name ?? meta?.name ?? meta?.given_name;
  return typeof v === 'string' ? v.trim().slice(0, 40) : '';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(!supabase && !allowPreview ? 'signed_out' : 'loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Apple only shares the name on the very first sign-in, so keep it until onboarding uses it.
  const [appleName, setAppleName] = useState('');

  const enter = useCallback(async (next: AuthUser | null, remembered?: Profile | null) => {
    if (!next) {
      AsyncStorage.removeItem(OFFLINE_KEY).catch(() => {});
      void clearRosterCache();
      setUser(null);
      setProfile(null);
      setStatus('signed_out');
      return;
    }
    let loaded: Profile | null;
    try {
      loaded = await backend.loadProfile(next.id);
      if (supabase) writeOfflineSession(next, loaded);
    } catch {
      // No connection: use the profile this phone remembers, so the person is not sent back to onboarding.
      loaded = remembered !== undefined ? remembered : ((await readOfflineSession())?.profile ?? null);
    }
    setUser(next);
    setProfile(loaded);
    setStatus('signed_in');
  }, []);

  useEffect(() => {
    if (!supabase) {
      // A store build without its keys stays signed out (the initial status already says so).
      if (!allowPreview) return;
      AsyncStorage.getItem(DEMO_USER_KEY)
        .then((v) => enter(v ? DEMO_USER : null))
        .catch(() => enter(null));
      return;
    }
    // If the saved sign-in cannot be checked (slow or no connection), show the welcome screen
    // after a few seconds instead of a blank one. A late answer still signs the person in.
    // With no connection at all, a phone that was signed in opens with what it remembers instead.
    const giveUp = setTimeout(() => {
      readOfflineSession().then((saved) => {
        if (saved) void enter(saved.user, saved.profile);
        else setStatus((s) => (s === 'loading' ? 'signed_out' : s));
      });
    }, 8000);
    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        const u = data.session?.user;
        if (u) return enter({ id: u.id, suggestedName: nameFromMetadata(u.user_metadata) });
        // The saved sign-in could not be renewed because there is no connection (flight mode, in the air):
        // stay signed in. A sign-in the server really refused is a different error and signs out below.
        if (error && isAuthRetryableFetchError(error)) {
          const saved = await readOfflineSession();
          if (saved) return enter(saved.user, saved.profile);
        }
        return enter(null);
      })
      .catch(() => enter(null))
      .finally(() => clearTimeout(giveUp));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') void enter(null);
      if (event === 'SIGNED_IN' && session?.user) {
        const u = session.user;
        void enter({ id: u.id, suggestedName: nameFromMetadata(u.user_metadata) });
      }
    });
    return () => {
      clearTimeout(giveUp);
      sub.subscription.unsubscribe();
    };
  }, [enter]);

  const value = useMemo<AuthState>(() => {
    const db = supabase;
    const signInDemo = async () => {
      if (!allowPreview) throw new Error(NOT_SET_UP_MESSAGE);
      await AsyncStorage.setItem(DEMO_USER_KEY, '1');
      await enter(DEMO_USER);
    };
    return {
      status,
      user: user && appleName && !user.suggestedName ? { ...user, suggestedName: appleName } : user,
      profile,
      demo: !db,

      async signInWithApple() {
        if (!db) return signInDemo();
        // Apple gets a hashed nonce; Supabase gets the raw one and checks they match.
        const rawNonce = Crypto.randomUUID();
        const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
        let credential: AppleAuthentication.AppleAuthenticationCredential;
        try {
          credential = await AppleAuthentication.signInAsync({
            requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
            nonce: hashed,
          });
        } catch (e) {
          if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
          throw e;
        }
        if (!credential.identityToken) throw new Error('Apple did not return a sign-in token. Please try again.');
        const given = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
        if (given) setAppleName(given.slice(0, 40));
        const { error } = await db.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
        if (error) throw error;
      },

      async signInWithGoogle() {
        if (!db) return signInDemo();
        const redirectTo = Linking.createURL('auth-callback');
        const { data, error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
        if (error) throw error;
        const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        if (result.type !== 'success') throw new SignInCancelled();
        const url = new URL(result.url);
        const problem = url.searchParams.get('error_description');
        if (problem) throw new Error(problem);
        const code = url.searchParams.get('code');
        if (!code) throw new Error('Google sign-in did not finish. Please try again.');
        const { error: exchangeError } = await db.auth.exchangeCodeForSession(code);
        if (exchangeError) throw exchangeError;
      },

      async sendCode(to) {
        if (!db) {
          if (!allowPreview) throw new Error(NOT_SET_UP_MESSAGE);
          return;
        }
        const { error } = await db.auth.signInWithOtp('phone' in to ? { phone: to.phone } : { email: to.email, options: { shouldCreateUser: true } });
        if (error) throw error;
      },

      async verifyCode(to, code) {
        if (!db) return signInDemo();
        const { error } =
          'phone' in to
            ? await db.auth.verifyOtp({ phone: to.phone, token: code, type: 'sms' })
            : await db.auth.verifyOtp({ email: to.email, token: code, type: 'email' });
        if (error) throw error;
      },

      signInDemo,

      async signOut() {
        if (db) {
          // Stop alerts for this account on this phone first, while the session can still do it.
          await turnOffNotifications();
          await db.auth.signOut();
        } else {
          await AsyncStorage.removeItem(DEMO_USER_KEY);
          await clearDemoData();
          await clearDemoSocial();
          await enter(null);
        }
      },

      async deleteAccount() {
        if (db) {
          const { error } = await db.functions.invoke('delete-account');
          if (error) throw new Error('We could not delete your account. Please try again, or email hello@crewjio.com.');
          await turnOffNotifications();
          // The account no longer exists, so end this phone's session without asking the server.
          await db.auth.signOut({ scope: 'local' }).catch(() => undefined);
        } else {
          await AsyncStorage.removeItem(DEMO_USER_KEY);
          await clearDemoData();
          await clearDemoSocial();
        }
        await enter(null);
      },

      async saveProfile(next) {
        await backend.saveProfile(next);
        if (db && user) writeOfflineSession(user, next);
        setProfile(next);
      },
    };
  }, [status, user, profile, appleName, enter]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** A friendly message for a sign-in error, or null when the user simply cancelled. */
export function signInErrorMessage(e: unknown): string | null {
  if (e instanceof SignInCancelled) return null;
  const msg = e instanceof Error ? e.message : String(e);
  if (/provider is not enabled|Unsupported provider/i.test(msg)) return 'This sign-in option is not switched on yet.';
  if (/rate limit|too many/i.test(msg)) return 'Too many tries. Please wait a minute and try again.';
  if (/expired|invalid.*(otp|token)|token has expired/i.test(msg)) return 'That code did not work. Check it or ask for a new one.';
  if (/network|fetch/i.test(msg)) return 'Can’t reach CrewJio right now. Check your internet and try again.';
  return msg;
}
