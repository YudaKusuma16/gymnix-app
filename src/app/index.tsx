import { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { authService } from '@/features/auth/services/authService';

export default function IndexGateScreen() {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    const resolveInitialRoute = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!active) return;

        if (session?.user?.id) {
          const shouldOnboard = await authService.needsOnboarding(session.user.id);
          if (!active) return;
          router.replace(shouldOnboard ? '/(onboarding)/gender' : '/(tabs)/home');
          return;
        }
      } catch {
        // Offline or guest fallback
      }

      if (active) {
        router.replace('/(tabs)/home');
      }
    };

    resolveInitialRoute();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <View style={styles.container}>
      <Image
        source={require('@/assets/images/gymnix-logo.png')}
        style={styles.logo}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 180,
    height: 180,
  },
});
