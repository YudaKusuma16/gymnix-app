import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef } from 'react';
import { AppState, LogBox, Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { authService } from '@/features/auth/services/authService';
import { workoutService } from '@/features/workout/services/workoutService';
import {
  dismissActiveWorkoutNotification,
  ensureWorkoutNotificationPermissions,
  showActiveWorkoutNotification,
  subscribeWorkoutNotificationTap,
} from '@/features/workout/utils/workoutNotifications';
import '../global.css';

// Force native Android/iOS system window background to pitch black (#000000)
SystemUI.setBackgroundColorAsync('#000000').catch(() => { });

// Suppress known upstream warning triggered by NativeWind/react-native-css-interop in React Native 0.88
LogBox.ignoreLogs(['ImageBackground is deprecated and will be removed in a future release.']);

// Prevent splash screen from auto-hiding before asset loading is complete
SplashScreen.preventAutoHideAsync().catch(() => { });

export default function RootLayout() {
  const router = useRouter();
  const appStateRef = useRef<string | null | undefined>(AppState.currentState);

  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    ...MaterialCommunityIcons.font,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      // Hide native splash once fonts are ready and React tree is mounted
      SplashScreen.hideAsync().catch(() => { });
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleUrl = async (url: string) => {
      if (!url) return;
      try {
        await authService.handleAuthCallbackUrl(url);
      } catch (e) {
        console.warn('[RootLayout] Auth callback error:', e);
      }
    };

    Linking.getInitialURL().then((url) => {
      if (url) handleUrl(url);
    });

    const sub = Linking.addEventListener('url', ({ url }) => {
      handleUrl(url);
    });

    return () => sub.remove();
  }, []);

  // Show device notification with active workout info when app goes to background/closed
  useEffect(() => {
    if (Platform.OS === 'web') return;

    ensureWorkoutNotificationPermissions().catch(() => {});

    let lastNotifiedAt = 0;

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;

      if (nextState === 'background' || nextState === 'inactive') {
        const now = Date.now();
        if (now - lastNotifiedAt < 1000) return;

        const active = workoutService.getActiveSession();
        if (active?.id) {
          lastNotifiedAt = now;
          const elapsedSeconds = workoutService.getActiveSessionElapsedSeconds();
          const exercises = workoutService.getActiveSessionExercises();
          const savedSets = workoutService.getSessionSets(active.id);
          const completedSetsCount = savedSets.filter((s) => s.completed).length;

          showActiveWorkoutNotification({
            title: active.title || 'Workout Session',
            elapsedSeconds,
            completedSetsCount,
            exercisesCount: Math.max(1, exercises.length),
          }).catch(() => {});
        }
      } else if (nextState === 'active') {
        dismissActiveWorkoutNotification().catch(() => {});
      }
    });

    const unsubscribeTap = subscribeWorkoutNotificationTap(() => {
      const active = workoutService.getActiveSession();
      if (active?.id) {
        const savedExercises = workoutService.getActiveSessionExercises();
        router.push({
          pathname: '/workout-active',
          params: {
            resume: 'true',
            sessionId: active.id,
            title: active.title || 'Workout Session',
            ...(savedExercises.length > 0
              ? { exercises: JSON.stringify(savedExercises) }
              : {}),
          },
        });
      }
    });

    return () => {
      appStateSub.remove();
      unsubscribeTap();
    };
  }, [router]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  const stackAnimation = Platform.OS === 'ios' ? 'slide_from_right' : 'fade_from_bottom';

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: '#000000' },
          animation: stackAnimation,
        }}>
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth/callback" options={{ animation: 'none' }} />
        <Stack.Screen name="(auth)" options={{ animation: stackAnimation }} />
        <Stack.Screen name="(onboarding)" options={{ animation: stackAnimation }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen
          name="(workout)/workout-active"
          options={{
            animation: 'none',
            presentation: 'transparentModal',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="(gyms)/gym-detail" options={{ animation: stackAnimation }} />
        <Stack.Screen name="(account)/settings" options={{ animation: stackAnimation }} />
        <Stack.Screen name="(account)/edit-profile" options={{ animation: stackAnimation }} />
        <Stack.Screen name="(workout)/exercise-list" options={{ animation: stackAnimation }} />
        <Stack.Screen name="(workout)/exercise-detail" options={{ animation: stackAnimation }} />
        <Stack.Screen
          name="(workout)/add-routine"
          options={{
            animation: 'none',
          }}
        />
      </Stack>
    </>
  );
}
