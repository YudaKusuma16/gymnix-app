import { formatElapsedSeconds } from '@/utils/formatters';
import { Platform } from 'react-native';

const ACTIVE_WORKOUT_CHANNEL_ID = 'active-workout';
const ACTIVE_WORKOUT_NOTIFICATION_ID = 'gymnix-active-workout';

type NotificationsModule = typeof import('expo-notifications');

let cachedNotificationsModule: NotificationsModule | null | undefined;
let handlerConfigured = false;
let channelReady = false;
let permissionGranted = false;

function hasRequiredNativeNotificationModules(): boolean {
  const expoModules = (globalThis as any)?.expo?.modules;
  if (!expoModules) return false;
  if (!expoModules.ExpoApplication) return false;
  if (Platform.OS === 'android' && !expoModules.ExpoTopicSubscriptionModule) {
    return false;
  }
  return true;
}

function getNotificationsModule(): NotificationsModule | null {
  if (Platform.OS === 'web') return null;
  if (cachedNotificationsModule !== undefined) {
    return cachedNotificationsModule;
  }

  if (!hasRequiredNativeNotificationModules()) {
    cachedNotificationsModule = null;
    return null;
  }

  try {
    // Lazy-load only when native modules are confirmed present in the current binary
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-notifications') as NotificationsModule;
    cachedNotificationsModule = mod;

    if (!handlerConfigured && mod?.setNotificationHandler) {
      mod.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowList: true,
        }),
      });
      handlerConfigured = true;
    }

    return mod;
  } catch (err) {
    console.warn('[WorkoutNotifications] Native notifications module unavailable:', err);
    cachedNotificationsModule = null;
    return null;
  }
}

/**
 * Request notification permissions and configure Android channel for active workout alerts.
 */
export async function ensureWorkoutNotificationPermissions(): Promise<boolean> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return false;

  try {
    if (Platform.OS === 'android' && !channelReady) {
      await Notifications.setNotificationChannelAsync(ACTIVE_WORKOUT_CHANNEL_ID, {
        name: 'Active Workout',
        importance: Notifications.AndroidImportance?.HIGH ?? 6,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: '#BE3144',
      });
      channelReady = true;
    }

    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') {
      permissionGranted = true;
      return true;
    }

    const requested = await Notifications.requestPermissionsAsync();
    permissionGranted = requested.status === 'granted';
    return permissionGranted;
  } catch (err) {
    console.warn('[WorkoutNotifications] Permission/channel setup failed:', err);
    return false;
  }
}

/**
 * Show a device notification summarizing the active workout immediately when the app is backgrounded/closed.
 */
export async function showActiveWorkoutNotification(info: {
  title: string;
  elapsedSeconds: number;
  completedSetsCount: number;
  exercisesCount: number;
}): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;

  try {
    if (!permissionGranted || (Platform.OS === 'android' && !channelReady)) {
      const ok = await ensureWorkoutNotificationPermissions();
      if (!ok) return;
    }

    const setLabel = info.completedSetsCount === 1 ? 'set' : 'sets';
    const exLabel = info.exercisesCount === 1 ? 'exercise' : 'exercises';

    await Notifications.scheduleNotificationAsync({
      identifier: ACTIVE_WORKOUT_NOTIFICATION_ID,
      content: {
        title: `${info.title} • Active Workout`,
        body: `${formatElapsedSeconds(info.elapsedSeconds)} elapsed • ${info.completedSetsCount} ${setLabel} • ${info.exercisesCount} ${exLabel}`,
        data: { route: '/workout-active' },
        ...(Platform.OS === 'android'
          ? { channelId: ACTIVE_WORKOUT_CHANNEL_ID, sticky: true }
          : {}),
      },
      trigger: null,
    });
  } catch (err) {
    console.warn('[WorkoutNotifications] Failed to schedule notification:', err);
  }
}

/**
 * Dismiss the active workout notification when returning to the app or ending the workout.
 */
export async function dismissActiveWorkoutNotification(): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;

  try {
    await Notifications.dismissNotificationAsync(ACTIVE_WORKOUT_NOTIFICATION_ID).catch(
      () => {}
    );
    await Notifications.cancelScheduledNotificationAsync(
      ACTIVE_WORKOUT_NOTIFICATION_ID
    ).catch(() => {});
  } catch {
    // Non-fatal
  }
}

/**
 * Subscribe to notification tap events safely without crashing when native module is unavailable.
 */
export function subscribeWorkoutNotificationTap(
  onWorkoutTap: () => void
): () => void {
  const Notifications = getNotificationsModule();
  if (!Notifications?.addNotificationResponseReceivedListener) {
    return () => {};
  }

  try {
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const targetRoute = response.notification.request.content.data?.route;
        if (targetRoute === '/workout-active') {
          onWorkoutTap();
        }
      }
    );
    return () => sub.remove();
  } catch {
    return () => {};
  }
}
