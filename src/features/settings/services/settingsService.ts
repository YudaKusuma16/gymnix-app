/**
 * Settings Service for Supabase user_settings & local persistence
 * Reference: arsitektur_full_fitness_tracking_expo_supabase.md (Section 6.2)
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { syncQueueService } from '@/features/workout/services/syncQueueService';
import { DistanceUnit, HeightUnit, WeightUnit } from '../types/settings.types';

export interface UserSettingsData {
  autoStartTimer: boolean;
  hapticCues: boolean;
  shareToFeed: boolean;
  weightUnit: WeightUnit;
  heightUnit: HeightUnit;
  distanceUnit: DistanceUnit;
}

const DEFAULT_SETTINGS: UserSettingsData = {
  autoStartTimer: true,
  hapticCues: true,
  shareToFeed: true,
  weightUnit: 'KG',
  heightUnit: 'CM',
  distanceUnit: 'KM',
};

const LAST_SCOPE_KEY = 'gymnix_settings_last_scope_v1';
let inMemorySettings: UserSettingsData | null = null;

function getSettingsCacheKey(scopeId: string): string {
  const safe = (scopeId || 'guest_local').replace(/[^A-Za-z0-9._-]/g, '_');
  return `gymnix_user_settings_v1_${safe}`;
}

function readCachedSettingsSync(scopeId?: string): UserSettingsData | null {
  try {
    const resolvedScope =
      scopeId ||
      (Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(LAST_SCOPE_KEY)
        : SecureStore.getItem(LAST_SCOPE_KEY)) ||
      'guest_local';
    const key = getSettingsCacheKey(resolvedScope);
    const raw =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(key)
        : SecureStore.getItem(key);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {}
  return null;
}

async function readCachedSettings(scopeId: string): Promise<UserSettingsData | null> {
  const key = getSettingsCacheKey(scopeId);
  try {
    const raw =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(key)
        : await SecureStore.getItemAsync(key);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {}
  return null;
}

async function writeCachedSettings(
  scopeId: string,
  settings: UserSettingsData
): Promise<void> {
  inMemorySettings = settings;
  const key = getSettingsCacheKey(scopeId);
  try {
    const raw = JSON.stringify(settings);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(LAST_SCOPE_KEY, scopeId);
      localStorage.setItem(key, raw);
    } else {
      await SecureStore.setItemAsync(LAST_SCOPE_KEY, scopeId);
      await SecureStore.setItemAsync(key, raw);
    }
  } catch {}
}

export const settingsService = {
  getCachedSettingsSync(): UserSettingsData | null {
    if (inMemorySettings) return inMemorySettings;
    const diskCached = readCachedSettingsSync();
    if (diskCached) {
      inMemorySettings = diskCached;
    }
    return diskCached;
  },

  clearCachedSettings(): void {
    inMemorySettings = null;
  },

  async getSettings(): Promise<UserSettingsData> {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;

      if (!user) {
        const guest = (await readCachedSettings('guest_local')) || DEFAULT_SETTINGS;
        inMemorySettings = guest;
        return guest;
      }

      const localCached = await readCachedSettings(user.id);
      if (localCached) {
        inMemorySettings = localCached;
      }

      const { data, error } = await supabase
        .from('user_settings')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error || !data) {
        const fallback = localCached || DEFAULT_SETTINGS;
        inMemorySettings = fallback;
        return fallback;
      }

      const resolved: UserSettingsData = {
        autoStartTimer: data.notifications_enabled ?? localCached?.autoStartTimer ?? true,
        hapticCues: data.haptic_feedback_enabled ?? localCached?.hapticCues ?? true,
        shareToFeed: localCached?.shareToFeed ?? true,
        weightUnit: (data.preferred_units === 'imperial' ? 'LBS' : 'KG') as WeightUnit,
        heightUnit: (data.preferred_units === 'imperial' ? 'FT' : 'CM') as HeightUnit,
        distanceUnit: (data.preferred_units === 'imperial' ? 'MI' : 'KM') as DistanceUnit,
      };
      await writeCachedSettings(user.id, resolved);
      return resolved;
    } catch {
      return DEFAULT_SETTINGS;
    }
  },

  async updateSettings(settings: Partial<UserSettingsData>): Promise<boolean> {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      const scopeId = user?.id || 'guest_local';

      // Merge partial update with existing settings so updating one toggle never resets other preferences
      const current = (await readCachedSettings(scopeId)) || (await this.getSettings());
      const merged: UserSettingsData = {
        ...current,
        ...settings,
      };
      await writeCachedSettings(scopeId, merged);

      if (!user) {
        return true;
      }

      const isImperial =
        merged.weightUnit === 'LBS' ||
        merged.heightUnit === 'FT' ||
        merged.distanceUnit === 'MI';

      const payload = {
        user_id: user.id,
        preferred_units: (isImperial ? 'imperial' : 'metric') as 'metric' | 'imperial',
        notifications_enabled: merged.autoStartTimer,
        haptic_feedback_enabled: merged.hapticCues,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('user_settings')
        .upsert(payload, { onConflict: 'user_id' });
      if (error) {
        syncQueueService.enqueue('settings', user.id, 'UPDATE', payload);
      }

      return true;
    } catch (e) {
      console.warn('[SettingsService] Save warning:', e);
      return false;
    }
  },
};
