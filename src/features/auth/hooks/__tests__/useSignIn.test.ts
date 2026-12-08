import { Alert } from 'react-native';
import { renderHook, act } from '@testing-library/react-native';
import { useSignIn } from '@/features/auth/hooks/useSignIn';
import { authService } from '@/features/auth/services/authService';
import { supabase } from '@/lib/supabase';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
    back: jest.fn(),
  }),
  useFocusEffect: (cb: () => void) => {
    cb();
  },
}));

jest.mock('@/features/auth/services/authService', () => ({
  authService: {
    signInWithEmail: jest.fn(),
    signInWithGoogle: jest.fn(),
    ensureProfileExists: jest.fn(),
  },
  formatAuthError: (err: any) =>
    err?.message?.includes('Invalid login credentials')
      ? 'Email atau password salah. Silakan periksa kembali.'
      : err?.message || 'Error',
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
      resetPasswordForEmail: jest.fn(),
    },
  },
}));

describe('useSignIn ViewModel Hook (Login Flow)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('shows validation message when email or password is empty', async () => {
    const { result } = await renderHook(() => useSignIn());

    await act(async () => {
      await result.current.handleSignIn();
    });

    expect(result.current.errorMessage).toBe(
      'Harap masukkan email dan password Anda.'
    );
    expect(authService.signInWithEmail).not.toHaveBeenCalled();
  });

  it('signs in with email & password and navigates to /(tabs)/home (happy path)', async () => {
    (authService.signInWithEmail as jest.Mock).mockResolvedValue({
      user: { id: 'u1' },
    });

    const { result } = await renderHook(() => useSignIn());

    await act(async () => {
      result.current.setEmail('  mickel@gymnix.app  ');
      result.current.setPassword('password123');
    });

    await act(async () => {
      await result.current.handleSignIn();
    });

    expect(authService.signInWithEmail).toHaveBeenCalledWith({
      email: 'mickel@gymnix.app',
      password: 'password123',
    });
    expect(mockReplace).toHaveBeenCalledWith('/(tabs)/home');
    expect(result.current.errorMessage).toBeNull();
  });

  it('sets Indonesian errorMessage when login fails (error path)', async () => {
    (authService.signInWithEmail as jest.Mock).mockRejectedValue(
      new Error('Invalid login credentials')
    );

    const { result } = await renderHook(() => useSignIn());

    await act(async () => {
      result.current.setEmail('mickel@gymnix.app');
      result.current.setPassword('wrongpass');
    });

    await act(async () => {
      await result.current.handleSignIn();
    });

    expect(result.current.errorMessage).toBe(
      'Email atau password salah. Silakan periksa kembali.'
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('handles Google Sign-In and forgot password email reset', async () => {
    (authService.signInWithGoogle as jest.Mock).mockResolvedValue({
      access_token: 'g_tok',
    });
    (supabase.auth.resetPasswordForEmail as jest.Mock).mockResolvedValue({
      error: null,
    });

    const { result } = await renderHook(() => useSignIn());

    // Forgot password with empty email prompts alert
    await act(async () => {
      await result.current.handleForgotPassword();
    });
    expect(Alert.alert).toHaveBeenCalledWith(
      'Reset Password',
      expect.any(String),
      expect.any(Array)
    );

    // Forgot password with filled email calls Supabase resetPasswordForEmail
    await act(async () => {
      result.current.setEmail('mickel@gymnix.app');
    });
    await act(async () => {
      await result.current.handleForgotPassword();
    });
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      'mickel@gymnix.app'
    );

    // Google Sign-In navigates to /(tabs)/home
    await act(async () => {
      await result.current.handleGoogleSignIn();
    });
    expect(authService.signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/(tabs)/home');
  });

  it('handles Google Sign-In failure and resetPasswordForEmail error', async () => {
    (authService.signInWithGoogle as jest.Mock).mockRejectedValue(
      new Error('OAuth cancelled')
    );
    (supabase.auth.resetPasswordForEmail as jest.Mock).mockResolvedValue({
      error: new Error('Rate limit'),
    });

    const { result } = await renderHook(() => useSignIn());

    await act(async () => {
      result.current.setEmail('mickel@gymnix.app');
    });

    await act(async () => {
      await result.current.handleForgotPassword();
      await result.current.handleGoogleSignIn();
    });

    expect(result.current.errorMessage).toBe('OAuth cancelled');
    expect(Alert.alert).toHaveBeenCalledWith('Gagal Mengirim', 'Rate limit', expect.any(Array));
  });
});
