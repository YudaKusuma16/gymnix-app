import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { authService } from '@/features/auth/services/authService';

export default function AuthCallbackScreen() {
  const router = useRouter();

  useEffect(() => {
    let isMounted = true;
    let navigated = false;

    const navigateHome = () => {
      if (!isMounted || navigated) return;
      navigated = true;
      router.replace('/(tabs)/home');
    };

    const navigateSignIn = () => {
      if (!isMounted || navigated) return;
      navigated = true;
      router.replace('/(auth)/sign-in');
    };

    // Check if session was already established by WebBrowser or URL detection
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        await authService.ensureProfileExists(session.user);
        navigateHome();
      }
    });

    // Listen for SIGNED_IN event while PKCE exchange or hash parsing completes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
        await authService.ensureProfileExists(session.user);
        navigateHome();
      }
    });

    // Safety fallback if no session is established
    const fallbackTimer = setTimeout(() => {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          navigateHome();
        } else {
          navigateSignIn();
        }
      });
    }, 5000);

    return () => {
      isMounted = false;
      clearTimeout(fallbackTimer);
      subscription.unsubscribe();
    };
  }, [router]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#000000',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <ActivityIndicator size="large" color="#BE3144" />
    </View>
  );
}
