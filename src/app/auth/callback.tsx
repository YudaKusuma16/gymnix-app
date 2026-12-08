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

    const navigateAuthenticated = async (user: any) => {
      if (!isMounted || navigated) return;
      navigated = true;
      await authService.ensureProfileExists(user);
      const shouldOnboard = user?.id
        ? await authService.needsOnboarding(user.id)
        : false;
      if (!isMounted) return;
      router.replace(shouldOnboard ? '/(onboarding)/gender' : '/(tabs)/home');
    };

    const navigateSignIn = () => {
      if (!isMounted || navigated) return;
      navigated = true;
      router.replace('/(auth)/sign-in');
    };

    // Check if session was already established by WebBrowser or URL detection
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        navigateAuthenticated(session.user);
      }
    });

    // Listen for SIGNED_IN event while PKCE exchange or hash parsing completes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
        navigateAuthenticated(session.user);
      }
    });

    // Safety fallback if no session is established
    const fallbackTimer = setTimeout(() => {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          navigateAuthenticated(session.user);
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
