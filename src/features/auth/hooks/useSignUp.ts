import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from '@/utils/haptics';
import { authService, formatAuthError } from '../services/authService';
import { supabase } from '@/lib/supabase';

export function useSignUp() {
  const router = useRouter();
  const isFocusedRef = useRef(true);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
      };
    }, [])
  );

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isEmailSubmittingRef = useRef(false);

  // Auto-navigate when authenticated via Google redirect
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isFocusedRef.current) return;
      if (event === 'SIGNED_IN' && session?.user && !isEmailSubmittingRef.current) {
        await authService.ensureProfileExists(session.user);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace('/(onboarding)/gender');
      }
    });
    return () => subscription.unsubscribe();
  }, [router]);

  const strength = useMemo(() => {
    if (!password) return { text: '', color: '#71717A', level: 0 };
    if (password.length < 6) return { text: 'Weak', color: '#EF4444', level: 1 };
    if (password.length < 10) return { text: 'Medium', color: '#F59E0B', level: 2 };
    return { text: 'Strong', color: '#10B981', level: 4 };
  }, [password]);

  const handleSignUp = useCallback(async () => {
    if (loading || googleLoading) return;
    setErrorMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || trimmedName.length < 2) {
      setErrorMessage('Harap masukkan nama lengkap Anda.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    if (!trimmedEmail || !trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      setErrorMessage('Harap masukkan format email yang valid.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password minimal 6 karakter.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    try {
      isEmailSubmittingRef.current = true;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setLoading(true);

      const data = await authService.signUpWithEmail({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Proceed to onboarding so user can input gender, height, weight, goal, and frequency
      if (data.session) {
        router.replace('/(onboarding)/gender');
      } else {
        router.replace('/(onboarding)/gender');
      }
    } catch (err: any) {
      isEmailSubmittingRef.current = false;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setErrorMessage(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  }, [fullName, email, password, loading, googleLoading, router]);

  const handleGoogleSignUp = useCallback(async () => {
    if (loading || googleLoading) return;
    setErrorMessage(null);

    try {
      Haptics.selectionAsync();
      setGoogleLoading(true);

      const session = await authService.signInWithGoogle();
      if (session) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const shouldOnboard = session.user?.id
          ? await authService.needsOnboarding(session.user.id)
          : true;
        router.replace(shouldOnboard ? '/(onboarding)/gender' : '/(tabs)/home');
      }
    } catch (err: any) {
      isEmailSubmittingRef.current = false;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setErrorMessage(formatAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }, [loading, googleLoading, router]);

  return {
    fullName,
    setFullName,
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    setShowPassword,
    loading,
    googleLoading,
    errorMessage,
    setErrorMessage,
    strength,
    handleSignUp,
    handleGoogleSignUp,
  };
}
