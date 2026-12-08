import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from '@/utils/haptics';
import { DistanceUnit, HeightUnit, WeightUnit } from '../types/settings.types';
import { settingsService } from '../services/settingsService';
import { profileService } from '@/features/profile/services/profileService';
import { workoutService } from '@/features/workout/services/workoutService';
import { supabase } from '@/lib/supabase';

export function useSettings() {
  const router = useRouter();

  const initialProfile = profileService.getCachedProfileSync();
  const initialSettings = settingsService.getCachedSettingsSync();

  // Profile Snapshot (hydrated synchronously on frame 0 from cache)
  const [profileName, setProfileName] = useState(
    () => initialProfile?.fullName || profileService.getCachedAthleteName() || 'User'
  );
  const [profileInitials, setProfileInitials] = useState(
    () => initialProfile?.initials || profileService.getCachedInitials() || 'U'
  );
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(
    () => initialProfile?.avatarUrl ?? profileService.getCachedAvatarUrl() ?? null
  );
  const [homeGymName, setHomeGymName] = useState(
    () => initialProfile?.homeGym?.name || ''
  );

  // Workout Experience States (hydrated synchronously on frame 0 from cache)
  const [autoStartTimer, setAutoStartTimerState] = useState(
    () => initialSettings?.autoStartTimer ?? true
  );
  const [hapticCues, setHapticCuesState] = useState(
    () => initialSettings?.hapticCues ?? true
  );
  const [shareToFeed, setShareToFeedState] = useState(
    () => initialSettings?.shareToFeed ?? true
  );

  // Units & Measurements States (hydrated synchronously on frame 0 from cache)
  const [weightUnit, setWeightUnitState] = useState<WeightUnit>(
    () => initialSettings?.weightUnit ?? 'KG'
  );
  const [heightUnit, setHeightUnitState] = useState<HeightUnit>(
    () => initialSettings?.heightUnit ?? 'CM'
  );
  const [distanceUnit, setDistanceUnitState] = useState<DistanceUnit>(
    () => initialSettings?.distanceUnit ?? 'KM'
  );

  // Sync latest settings & profile whenever screen gains focus
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      settingsService.getSettings().then((s) => {
        if (isMounted) {
          setAutoStartTimerState(s.autoStartTimer);
          setHapticCuesState(s.hapticCues);
          setShareToFeedState(s.shareToFeed);
          setWeightUnitState(s.weightUnit);
          setHeightUnitState(s.heightUnit);
          setDistanceUnitState(s.distanceUnit);
        }
      });

      profileService.getProfile().then((p) => {
        if (isMounted) {
          setProfileName(p.fullName || 'User');
          setProfileInitials(p.initials || 'U');
          setProfileAvatarUrl(p.avatarUrl || null);
          setHomeGymName(p.homeGym.name || '');
        }
      });

      return () => {
        isMounted = false;
      };
    }, [])
  );

  const setAutoStartTimer = (val: boolean) => {
    setAutoStartTimerState(val);
    settingsService.updateSettings({ autoStartTimer: val });
  };

  const setHapticCues = (val: boolean) => {
    setHapticCuesState(val);
    settingsService.updateSettings({ hapticCues: val });
  };

  const setShareToFeed = (val: boolean) => {
    setShareToFeedState(val);
    settingsService.updateSettings({ shareToFeed: val });
  };

  const setWeightUnit = (val: WeightUnit) => {
    setWeightUnitState(val);
    settingsService.updateSettings({ weightUnit: val });
  };

  const setHeightUnit = (val: HeightUnit) => {
    setHeightUnitState(val);
    settingsService.updateSettings({ heightUnit: val });
  };

  const setDistanceUnit = (val: DistanceUnit) => {
    setDistanceUnitState(val);
    settingsService.updateSettings({ distanceUnit: val });
  };

  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  const handleSignOut = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    setShowSignOutConfirm(true);
  };

  const confirmSignOut = async () => {
    setShowSignOutConfirm(false);
    profileService.clearCachedProfile();
    settingsService.clearCachedSettings();
    workoutService.setUserScope(null);
    try {
      await supabase.auth.signOut();
    } catch {}
    router.replace('/(auth)/sign-in');
  };

  const goBack = () => {
    Haptics.selectionAsync();
    router.back();
  };

  return {
    profileName,
    profileInitials,
    profileAvatarUrl,
    homeGymName,
    autoStartTimer,
    setAutoStartTimer,
    hapticCues,
    setHapticCues,
    shareToFeed,
    setShareToFeed,
    weightUnit,
    setWeightUnit,
    heightUnit,
    setHeightUnit,
    distanceUnit,
    setDistanceUnit,
    showSignOutConfirm,
    setShowSignOutConfirm,
    handleSignOut,
    confirmSignOut,
    goBack,
  };
}
