import * as WebBrowser from 'expo-web-browser';
import {
  authService,
  formatAuthError,
} from '@/features/auth/services/authService';
import { profileService } from '@/features/profile/services/profileService';
import { workoutService } from '@/features/workout/services/workoutService';
import { supabase } from '@/lib/supabase';

jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

jest.mock('expo-linking', () => ({
  parse: jest.fn((rawUrl: string) => {
    const queryIdx = rawUrl.indexOf('?');
    const hashIdx = rawUrl.indexOf('#');
    const queryPart =
      queryIdx >= 0
        ? rawUrl.slice(queryIdx + 1, hashIdx >= 0 ? hashIdx : undefined)
        : '';
    const params = new URLSearchParams(queryPart);
    return {
      queryParams: Object.fromEntries(params.entries()),
    };
  }),
}));

jest.mock('@/features/profile/services/profileService', () => ({
  profileService: {
    setCachedProfile: jest.fn(),
    clearCachedProfile: jest.fn(),
  },
}));

jest.mock('@/features/workout/services/workoutService', () => ({
  workoutService: {
    setUserScope: jest.fn(),
  },
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      signInWithOAuth: jest.fn(),
      exchangeCodeForSession: jest.fn(),
      setSession: jest.fn(),
      signOut: jest.fn(),
      getSession: jest.fn(),
      getUser: jest.fn(),
    },
    from: jest.fn(),
  },
}));

describe('authService (Authentication Repository with Mocked Supabase)', () => {
  const mockMaybeSingle = jest.fn();
  const mockInsert = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockMaybeSingle.mockResolvedValue({ data: { id: 'user_1' } });
    mockInsert.mockResolvedValue({ error: null });
    (supabase.from as jest.Mock).mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: mockMaybeSingle,
        }),
      }),
      insert: mockInsert,
    });
  });

  it('translates all Supabase auth errors into user-friendly Indonesian messages', () => {
    expect(formatAuthError(null)).toBe('Terjadi kesalahan. Silakan coba lagi.');
    expect(formatAuthError(new Error('Invalid login credentials'))).toBe(
      'Email atau password salah. Silakan periksa kembali.'
    );
    expect(formatAuthError(new Error('User already registered'))).toBe(
      'Email ini sudah terdaftar. Silakan login.'
    );
    expect(
      formatAuthError(new Error('Password should be at least 6 characters'))
    ).toBe('Password minimal 6 karakter.');
    expect(formatAuthError(new Error('Email not confirmed'))).toBe(
      'Email belum dikonfirmasi. Periksa kotak masuk email Anda.'
    );
    expect(formatAuthError(new Error('Network request failed'))).toBe(
      'Koneksi internet bermasalah. Periksa jaringan Anda.'
    );
    expect(formatAuthError(new Error('Custom error'))).toBe('Custom error');
  });

  it('signs in with trimmed email and ensures profile exists (happy path)', async () => {
    const mockUser = {
      id: 'user_12345',
      email: 'mickel@gymnix.app',
      user_metadata: { display_name: 'Mickel' },
    };
    (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValue({
      data: { user: mockUser, session: { access_token: 'jwt_123' } },
      error: null,
    });

    const result = await authService.signInWithEmail({
      email: '  mickel@gymnix.app  ',
      password: 'secretpassword',
    });

    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'mickel@gymnix.app',
      password: 'secretpassword',
    });
    expect(result.user).toEqual(mockUser);
    expect(profileService.setCachedProfile).toHaveBeenCalledWith(
      'Mickel',
      null
    );
  });

  it('throws on invalid login credentials (error path)', async () => {
    (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValue({
      data: { user: null, session: null },
      error: new Error('Invalid login credentials'),
    });

    await expect(
      authService.signInWithEmail({
        email: 'wrong@gymnix.app',
        password: 'wrong',
      })
    ).rejects.toThrow('Invalid login credentials');
  });

  it('signs up a new user and inserts a new profile row when none exists', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null });
    const mockUser = {
      id: '99887766',
      email: 'newathlete@gymnix.app',
      user_metadata: {
        full_name: 'New Athlete',
        picture: 'https://img.example/avatar.jpg',
      },
    };
    (supabase.auth.signUp as jest.Mock).mockResolvedValue({
      data: { user: mockUser, session: { access_token: 'jwt_new' } },
      error: null,
    });

    const res = await authService.signUpWithEmail({
      email: ' newathlete@gymnix.app ',
      password: 'password123',
      fullName: ' New Athlete ',
    });

    expect(res.user).toEqual(mockUser);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '99887766',
        display_name: 'New Athlete',
        avatar_path: 'https://img.example/avatar.jpg',
      })
    );
  });

  it('handles Google OAuth PKCE code callback and implicit hash token callback', async () => {
    const mockUser = {
      id: 'google_u1',
      email: 'google@gymnix.app',
      user_metadata: { name: 'Google Lifter' },
    };
    (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValue({
      data: { user: mockUser, session: { access_token: 'pkce_jwt' } },
      error: null,
    });

    const pkceResult = await authService.handleAuthCallbackUrl(
      'gymnix://auth/callback?code=pkce_code_123'
    );
    expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledWith(
      'pkce_code_123'
    );
    expect(pkceResult?.user).toEqual(mockUser);

    (supabase.auth.setSession as jest.Mock).mockResolvedValue({
      data: { user: mockUser, session: { access_token: 'implicit_jwt' } },
      error: null,
    });

    const hashResult = await authService.handleAuthCallbackUrl(
      'gymnix://auth/callback#access_token=acc_1&refresh_token=ref_1'
    );
    expect(supabase.auth.setSession).toHaveBeenCalledWith({
      access_token: 'acc_1',
      refresh_token: 'ref_1',
    });
    expect(hashResult?.user).toEqual(mockUser);
  });

  it('completes Google OAuth flow via WebBrowser on native devices', async () => {
    const mockUser = {
      id: 'google_u2',
      email: 'g2@gymnix.app',
      user_metadata: { name: 'G2' },
    };
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValue({
      data: { url: 'https://accounts.google.com/o/oauth2/v2/auth' },
      error: null,
    });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
      type: 'success',
      url: 'gymnix://auth/callback?code=google_code_99',
    });
    (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValue({
      data: { user: mockUser, session: { access_token: 'g_jwt' } },
      error: null,
    });

    const sessionData = await authService.signInWithGoogle();
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalled();
    expect(sessionData).toBeTruthy();
  });

  it('clears cached profile, resets workout scope, and reads session & user', async () => {
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { access_token: 'tok' } },
      error: null,
    });
    (supabase.auth.getUser as jest.Mock).mockResolvedValue({
      data: { user: { id: 'u1' } },
      error: null,
    });

    await authService.signOut();
    expect(profileService.clearCachedProfile).toHaveBeenCalledTimes(1);
    expect(workoutService.setUserScope).toHaveBeenCalledWith(null);

    expect(await authService.getSession()).toEqual({ access_token: 'tok' });
    expect(await authService.getUser()).toEqual({ id: 'u1' });
  });
});
