import { profileService } from '@/features/profile/services/profileService';
import { workoutService } from '@/features/workout/services/workoutService';
import { supabase } from '@/lib/supabase';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { NativeModules, Platform } from 'react-native';
import { AuthCredentials, SignUpCredentials } from '../types/auth.types';

WebBrowser.maybeCompleteAuthSession();

// Deduplicate concurrent OAuth callback handling between WebBrowser and Linking listeners
let inFlightAuthUrl: string | null = null;
let inFlightAuthPromise: Promise<any> | null = null;

export function formatAuthError(error: any): string {
  if (!error) return 'Terjadi kesalahan. Silakan coba lagi.';
  const msg = error.message || String(error);
  if (msg.includes('Invalid login credentials')) {
    return 'Email atau password salah. Silakan periksa kembali.';
  }
  if (msg.includes('User already registered') || msg.includes('already registered')) {
    return 'Email ini sudah terdaftar. Silakan login.';
  }
  if (msg.includes('Password should be at least 6 characters')) {
    return 'Password minimal 6 karakter.';
  }
  if (msg.includes('Email not confirmed')) {
    return 'Email belum dikonfirmasi. Periksa kotak masuk email Anda.';
  }
  if (msg.includes('Network request failed')) {
    return 'Koneksi internet bermasalah. Periksa jaringan Anda.';
  }
  return msg;
}

const ONBOARDING_DONE_KEY_PREFIX = 'gymnix_onboarding_done_v1_';

async function readOnboardingDoneFlag(userId: string): Promise<boolean> {
  const key = `${ONBOARDING_DONE_KEY_PREFIX}${userId}`;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return localStorage.getItem(key) === 'true';
    }
    return (await SecureStore.getItemAsync(key)) === 'true';
  } catch {
    return false;
  }
}

async function saveOnboardingDoneFlag(userId: string): Promise<void> {
  const key = `${ONBOARDING_DONE_KEY_PREFIX}${userId}`;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(key, 'true');
    } else {
      await SecureStore.setItemAsync(key, 'true');
    }
  } catch {
    // non-fatal cache write error
  }
}

export const authService = {
  /**
   * Sign In with Email and Password
   */
  async signInWithEmail({ email, password }: AuthCredentials) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;

    if (data.user) {
      await this.ensureProfileExists(data.user);
    }
    return data;
  },

  /**
   * Sign Up with Email, Password, and Full Name
   */
  async signUpWithEmail({ email, password, fullName }: SignUpCredentials) {
    const trimmedName = fullName.trim();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          display_name: trimmedName,
          full_name: trimmedName,
        },
      },
    });
    if (error) throw error;

    if (data.user) {
      await this.ensureProfileExists(data.user, trimmedName);
    }
    return data;
  },

  /**
   * Get environment-aware Redirect URL.
   * - In Web: uses current origin (`http://localhost:<port>/auth/callback`).
   * - In Expo Go / Dev: extracts the active Metro IP (e.g. `exp://192.168.1.x:8081/--/auth/callback`)
   *   because Android OS cannot handle custom schemes like `gymnix://` inside Expo Go.
   * - In Standalone APK / Production: uses custom scheme `gymnix://auth/callback`.
   */
  getRedirectUrl(): string {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.location?.origin) {
        return `${window.location.origin}/auth/callback`;
      }
      return 'http://localhost:8081/auth/callback';
    }

    // Try resolving Metro Bundler host from NativeModules or Constants
    let metroHost: string | null = null;
    if (Constants.expoConfig?.hostUri) {
      metroHost = Constants.expoConfig.hostUri;
    } else if (NativeModules.SourceCode?.scriptURL) {
      try {
        const match = NativeModules.SourceCode.scriptURL.match(/https?:\/\/([^/]+)/);
        if (match && match[1]) {
          metroHost = match[1];
        }
      } catch { }
    }

    // If running in Expo Go or in development mode (__DEV__)
    const isExpoGo =
      Boolean(Constants.expoGoConfig) ||
      Constants.appOwnership === 'expo' ||
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      __DEV__;

    if (isExpoGo && metroHost) {
      const cleanHost = metroHost.replace(/\/.*$/, '');
      const expUrl = `exp://${cleanHost}/--/auth/callback`;
      console.log('[authService] Resolved Expo Go redirect URL:', expUrl);
      return expUrl;
    }

    // Fallback for standalone APK / production builds
    return 'gymnix://auth/callback';
  },

  /**
   * Handle an OAuth redirect URL (PKCE code or implicit grant tokens) once,
   * deduplicating concurrent calls from WebBrowser and Linking listeners.
   */
  async handleAuthCallbackUrl(url: string) {
    if (!url) return null;

    if (inFlightAuthUrl === url && inFlightAuthPromise) {
      return inFlightAuthPromise;
    }

    inFlightAuthUrl = url;
    inFlightAuthPromise = (async () => {
      const parsedUrl = Linking.parse(url);

      // 1. Check for PKCE Authorization Code
      const code = parsedUrl.queryParams?.code as string | undefined;
      if (code) {
        const { data: sessionData, error: sessionError } = await supabase.auth.exchangeCodeForSession(code);
        if (sessionError) throw sessionError;
        if (sessionData.user) {
          await this.ensureProfileExists(sessionData.user);
        }
        return sessionData;
      }

      // 2. Check for Implicit Grant Tokens (in query params or hash fragment)
      let accessToken = parsedUrl.queryParams?.access_token as string | undefined;
      let refreshToken = parsedUrl.queryParams?.refresh_token as string | undefined;

      if (!accessToken && url.includes('#')) {
        const hash = url.split('#')[1];
        const params = new URLSearchParams(hash);
        accessToken = params.get('access_token') || undefined;
        refreshToken = params.get('refresh_token') || undefined;
      }

      if (accessToken && refreshToken) {
        const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessionError) throw sessionError;
        if (sessionData.user) {
          await this.ensureProfileExists(sessionData.user);
        }
        return sessionData;
      }

      return null;
    })().finally(() => {
      inFlightAuthUrl = null;
      inFlightAuthPromise = null;
    });

    return inFlightAuthPromise;
  },

  /**
   * Sign In with Google OAuth via WebBrowser and Deep Linking (native) or standard redirect (web)
   */
  async signInWithGoogle() {
    const redirectUrl = this.getRedirectUrl();
    console.log('[authService] Google OAuth redirectUrl:', redirectUrl);

    if (Platform.OS === 'web') {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: false,
        },
      });
      if (error) throw error;
      return null;
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
        skipBrowserRedirect: true,
      },
    });

    if (error) throw error;
    if (!data?.url) throw new Error('Gagal mendapatkan URL autentikasi Google dari Supabase.');

    console.log('[authService] Opening WebBrowser with URL:', data.url);
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl, {
      showInRecents: true,
    });
    console.log('[authService] WebBrowser result type:', result.type);

    if (result.type === 'success' && result.url) {
      console.log('[authService] WebBrowser result url:', result.url);
      try {
        const sessionData = await this.handleAuthCallbackUrl(result.url);
        if (sessionData) return sessionData;
      } catch (callbackErr) {
        console.warn('[authService] callback handling error, checking active session:', callbackErr);
      }
    }

    // Fallback: If on Android the browser was dismissed but session was already set via deep link in _layout
    const { data: currentSession } = await supabase.auth.getSession();
    if (currentSession?.session?.user) {
      await this.ensureProfileExists(currentSession.session.user);
      return currentSession.session;
    }

    return null;
  },

  /**
   * Guarantee that public.profiles has a matching record for the user
   */
  async ensureProfileExists(user: any, fallbackName?: string) {
    try {
      const { data: existing } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .maybeSingle();

      const displayName =
        fallbackName ||
        user.user_metadata?.display_name ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email?.split('@')[0] ||
        '';

      if (displayName && displayName !== 'Athlete' && displayName !== 'User') {
        const firstName = displayName.trim().split(' ')[0];
        profileService.setCachedProfile(
          firstName,
          user.user_metadata?.avatar_url || user.user_metadata?.picture || null
        );
      }

      if (!existing) {
        const initialName = displayName || 'Athlete';
        const rawUsername = (user.email?.split('@')[0] || 'athlete').toLowerCase().replace(/[^a-z0-9_]/g, '');
        const username = `@${rawUsername}_${user.id.slice(0, 4)}`;
        const initialAvatar =
          user.user_metadata?.avatar_url || user.user_metadata?.picture || null;

        await supabase.from('profiles').insert({
          id: user.id,
          display_name: initialName,
          username: username,
          avatar_path: initialAvatar,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn('[authService] ensureProfileExists error:', e);
    }
  },

  /**
   * Check whether the authenticated user still needs to complete initial onboarding
   */
  async needsOnboarding(userId: string): Promise<boolean> {
    if (await readOnboardingDoneFlag(userId)) {
      return false;
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('gender, fitness_goal, experience_level')
        .eq('id', userId)
        .maybeSingle();

      // When offline or experiencing a network error, never force onboarding again
      if (error) return false;
      if (!data) return true;

      const needs = !data.gender && !data.fitness_goal && !data.experience_level;
      if (!needs) {
        await saveOnboardingDoneFlag(userId);
      }
      return needs;
    } catch {
      return false;
    }
  },

  /**
   * Sign out current user
   */
  async signOut() {
    profileService.clearCachedProfile();
    workoutService.setUserScope(null);
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  /**
   * Get active session
   */
  async getSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session;
  },

  /**
   * Get authenticated user
   */
  async getUser() {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) throw error;
    return user;
  },
};
