/**
 * Profile Service with Supabase Database & Storage Integration
 * Reference: arsitektur_full_fitness_tracking_expo_supabase.md (Section 6.1, 7.6)
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { uploadAvatar, getPublicUrl, getSignedUrl } from '@/lib/storage';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import { workoutService } from '@/features/workout/services/workoutService';
import { AthleteProfile } from '../types/profile.types';

const PROFILE_CACHE_KEY = 'gymnix_cached_athlete_profile_v1';
const FULL_PROFILE_CACHE_KEY_PREFIX = 'gymnix_full_profile_v1_';
const LOCAL_AVATAR_CACHE_KEY = 'gymnix_local_avatar_uri_v1';

async function saveFullProfileCache(userId: string, profile: AthleteProfile): Promise<void> {
  const key = `${FULL_PROFILE_CACHE_KEY_PREFIX}${userId}`;
  try {
    const raw = JSON.stringify(profile);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(key, raw);
    } else {
      await SecureStore.setItemAsync(key, raw);
    }
  } catch {
    // non-fatal cache write error
  }
}

async function readFullProfileCache(userId: string): Promise<AthleteProfile | null> {
  const key = `${FULL_PROFILE_CACHE_KEY_PREFIX}${userId}`;
  try {
    const raw =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(key)
        : await SecureStore.getItemAsync(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AthleteProfile;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

async function saveLocalAvatarUri(userId: string, uri: string): Promise<void> {
  try {
    const key = `${LOCAL_AVATAR_CACHE_KEY}_${userId}`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(key, uri);
    } else {
      await SecureStore.setItemAsync(key, uri);
    }
  } catch {}
}

async function readLocalAvatarUri(userId: string): Promise<string | null> {
  try {
    const key = `${LOCAL_AVATAR_CACHE_KEY}_${userId}`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return localStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

let inMemoryAthleteName = '';
let inMemoryAvatarUrl: string | null = null;
let inMemoryInitials = 'U';
let inMemoryFullProfile: AthleteProfile | null = null;

export function computeProfileInitials(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned || cleaned === 'User' || cleaned === 'Athlete') return 'U';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

// Synchronously load cache if on web
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.athleteName) inMemoryAthleteName = parsed.athleteName;
      if (parsed.avatarUrl) inMemoryAvatarUrl = parsed.avatarUrl;
      if (parsed.initials) inMemoryInitials = parsed.initials;
    }
  } catch {}
} else {
  // On native, load asynchronously from SecureStore as early as possible
  SecureStore.getItemAsync(PROFILE_CACHE_KEY)
    .then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed.athleteName) inMemoryAthleteName = parsed.athleteName;
          if (parsed.avatarUrl) inMemoryAvatarUrl = parsed.avatarUrl;
          if (parsed.initials) inMemoryInitials = parsed.initials;
        } catch {}
      }
    })
    .catch(() => {});
}

export const DEFAULT_PROFILE: AthleteProfile = {
  id: '',
  fullName: 'User',
  username: '@user',
  avatarUrl: null,
  initials: 'U',
  memberSince: '',
  tier: 'Athlete',
  homeGym: {
    id: '',
    name: 'No Gym Selected',
    distance: '',
  },
  vitals: {
    heightCm: 0,
    weightKg: 0,
    weightDeltaWk: 0,
    bmi: 0,
    bmiStatus: '-',
    calorieCap: 0,
    calorieMode: '-',
    currentStreakDays: 0,
    bestStreakDays: 0,
  },
  personalRecords: {
    wilksScore: 0,
    totalVolumeKg: 0,
    squatKg: 0,
    squatDate: '-',
    benchKg: 0,
    benchDate: '-',
    isBenchPr: false,
    deadliftKg: 0,
    deadliftDate: '-',
  },
  trainingProgram: {
    primaryObjective: '-',
    frequency: '-',
    splitType: '-',
    experienceLevel: '-',
  },
};

export const profileService = {
  /**
   * Fast synchronous accessor for cached athlete name
   */
  getCachedAthleteName(): string {
    return inMemoryAthleteName;
  },

  /**
   * Fast synchronous accessor for cached avatar URL
   */
  getCachedAvatarUrl(): string | null {
    return inMemoryAvatarUrl;
  },

  /**
   * Fast synchronous accessor for full cached profile
   */
  getCachedProfileSync(): AthleteProfile | null {
    return inMemoryFullProfile;
  },

  /**
   * Fast synchronous accessor for cached initials
   */
  getCachedInitials(): string {
    return inMemoryInitials;
  },

  /**
   * Update the fast local memory + disk cache
   */
  setCachedProfile(name: string, avatarUrl: string | null = null) {
    const trimmed = (name || '').trim();
    const isCustomName = Boolean(trimmed && trimmed !== 'Athlete' && trimmed !== 'User');
    if (!isCustomName && !avatarUrl) return;

    if (isCustomName) {
      inMemoryAthleteName = trimmed.split(/\s+/)[0];
      inMemoryInitials = computeProfileInitials(trimmed);
    }
    if (avatarUrl !== null && avatarUrl !== undefined) {
      inMemoryAvatarUrl = avatarUrl;
    }

    const data = JSON.stringify({
      athleteName: inMemoryAthleteName,
      avatarUrl: inMemoryAvatarUrl,
      initials: inMemoryInitials,
    });

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        localStorage.setItem(PROFILE_CACHE_KEY, data);
      } catch {}
    } else {
      SecureStore.setItemAsync(PROFILE_CACHE_KEY, data).catch(() => {});
    }
  },

  /**
   * Clear cached athlete identity (called on sign-out or when in guest mode)
   */
  clearCachedProfile() {
    inMemoryAthleteName = '';
    inMemoryAvatarUrl = null;
    inMemoryInitials = DEFAULT_PROFILE.initials;
    inMemoryFullProfile = null;

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        localStorage.removeItem(PROFILE_CACHE_KEY);
      } catch {}
    } else {
      SecureStore.deleteItemAsync(PROFILE_CACHE_KEY).catch(() => {});
    }
  },

  /**
   * Get current athlete profile from Supabase with graceful fallback
   */
  async getProfile(): Promise<AthleteProfile> {
    try {
      const { data: { session } } = await supabase.auth.getSession();

      if (!session?.user) {
        this.clearCachedProfile();
        return DEFAULT_PROFILE;
      }

      const authRes = await supabase.auth.getUser().catch(() => null);
      const user = authRes?.data?.user ?? session.user;

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (error || !data) {
        const cached =
          (inMemoryFullProfile?.id === user.id ? inMemoryFullProfile : null) ||
          (await readFullProfileCache(user.id));
        if (cached) {
          inMemoryFullProfile = cached;
          this.setCachedProfile(cached.fullName, cached.avatarUrl ?? null);
          return cached;
        }
        return {
          ...DEFAULT_PROFILE,
          id: user.id,
          fullName:
            user.user_metadata?.display_name ||
            user.user_metadata?.full_name ||
            user.email?.split('@')[0] ||
            DEFAULT_PROFILE.fullName,
          initials: computeProfileInitials(
            user.user_metadata?.display_name ||
              user.user_metadata?.full_name ||
              user.email?.split('@')[0]
          ),
        };
      }

      // Map Supabase snake_case row to AthleteProfile domain object
      let avatarUrl: string | null = DEFAULT_PROFILE.avatarUrl ?? null;
      if (data.avatar_path) {
        if (data.avatar_path.startsWith('http')) {
          avatarUrl = data.avatar_path;
        } else {
          // Bucket 'avatars' is public; fall back to signed URL if needed
          avatarUrl = getPublicUrl('avatars', data.avatar_path) || (await getSignedUrl('avatars', data.avatar_path, 60 * 60 * 24));
        }
      }
      if (!avatarUrl) {
        avatarUrl = (await readLocalAvatarUri(user.id)) || user.user_metadata?.avatar_url || user.user_metadata?.picture || null;
      }

      const displayName = data.display_name || user.user_metadata?.display_name || user.user_metadata?.full_name || 'User';
      this.setCachedProfile(displayName, avatarUrl);

      const initials = computeProfileInitials(displayName);

      // Compute age from date_of_birth if stored
      let resolvedAge: number | null = null;
      if (data.date_of_birth) {
        const dobYear = new Date(data.date_of_birth).getFullYear();
        const currentYear = new Date().getFullYear();
        if (!Number.isNaN(dobYear) && currentYear > dobYear && currentYear - dobYear < 120) {
          resolvedAge = currentYear - dobYear;
        }
      }

      const memberSince = data.created_at
        ? String(new Date(data.created_at).getFullYear())
        : '';

      // Fetch dynamic PRs from database (resolving exercise IDs to real exercise names) + local sets fallback
      const { data: prData } = await supabase
        .from('personal_records')
        .select('*')
        .eq('user_id', user.id);

      const cachedExercises = exerciseService.getCachedSync();
      const exerciseNameById = new Map<string, string>();
      for (const ex of cachedExercises) {
        exerciseNameById.set(ex.id, ex.name.toLowerCase());
      }

      let squatKg = DEFAULT_PROFILE.personalRecords.squatKg;
      let benchKg = DEFAULT_PROFILE.personalRecords.benchKg;
      let deadliftKg = DEFAULT_PROFILE.personalRecords.deadliftKg;
      let squatDate = DEFAULT_PROFILE.personalRecords.squatDate;
      let benchDate = DEFAULT_PROFILE.personalRecords.benchDate;
      let deadliftDate = DEFAULT_PROFILE.personalRecords.deadliftDate;

      const applyPrCandidate = (exLabel: string, weightVal: number, dateIso?: string | null) => {
        if (!weightVal || weightVal <= 0) return;
        const lower = exLabel.toLowerCase();
        const shortDate = dateIso ? new Date(dateIso).toISOString().split('T')[0] : '-';
        if (lower.includes('squat') && weightVal > squatKg) {
          squatKg = weightVal;
          squatDate = shortDate;
        } else if (lower.includes('bench') && weightVal > benchKg) {
          benchKg = weightVal;
          benchDate = shortDate;
        } else if (lower.includes('deadlift') && weightVal > deadliftKg) {
          deadliftKg = weightVal;
          deadliftDate = shortDate;
        }
      };

      if (prData && prData.length > 0) {
        for (const pr of prData) {
          const resolvedExName =
            exerciseNameById.get(pr.exercise_id) || pr.exercise_id || '';
          applyPrCandidate(resolvedExName, Number(pr.record_value), pr.achieved_at);
        }
      }

      // Also scan user's completed workout sessions & local sets so PRs reflect immediately even offline
      const recentHistory = await workoutService.getWorkoutHistory(100);
      for (const sess of recentHistory) {
        const sets = workoutService.getSessionSets(sess.id);
        for (const s of sets) {
          if (!s.completed || s.weightKg <= 0) continue;
          const exName = String(s.logId || '').split('_log_')[1] || sess.title || '';
          applyPrCandidate(exName, Number(s.weightKg), sess.started_at);
        }
      }

      const totalVolumeKg = squatKg + benchKg + deadliftKg;

      const heightCm = Number(data.height_cm) || DEFAULT_PROFILE.vitals.heightCm;
      const weightKg = Number(data.weight_kg) || DEFAULT_PROFILE.vitals.weightKg;

      let bmi = DEFAULT_PROFILE.vitals.bmi;
      let bmiStatus = DEFAULT_PROFILE.vitals.bmiStatus;
      let calorieCap = DEFAULT_PROFILE.vitals.calorieCap;
      let calorieMode = DEFAULT_PROFILE.vitals.calorieMode;

      if (heightCm > 0 && weightKg > 0) {
        bmi = Math.round((weightKg / Math.pow(heightCm / 100, 2)) * 10) / 10;
        if (bmi < 18.5) bmiStatus = 'Underweight';
        else if (bmi < 25) bmiStatus = 'Optimal';
        else if (bmi < 30) bmiStatus = 'Overweight';
        else bmiStatus = 'High';

        const isFemale = String(data.gender || '').toLowerCase() === 'female';
        const ageForBmr = resolvedAge || 25;
        const bmr = 10 * weightKg + 6.25 * heightCm - 5 * ageForBmr + (isFemale ? -161 : 5);
        const tdee = Math.round(bmr * 1.55);
        const goalLower = String(data.fitness_goal || '').toLowerCase();

        if (goalLower.includes('fat') || goalLower.includes('lose') || goalLower.includes('cut')) {
          calorieCap = Math.max(1400, tdee - 400);
          calorieMode = 'Deficit Target';
        } else if (goalLower.includes('muscle') || goalLower.includes('hypertrophy') || goalLower.includes('strength')) {
          calorieCap = tdee + 300;
          calorieMode = 'Lean Surplus';
        } else {
          calorieCap = tdee;
          calorieMode = 'BMR/TDEE Active';
        }
      }

      const resolvedProfile: AthleteProfile = {
        ...DEFAULT_PROFILE,
        id: data.id,
        fullName: data.display_name || DEFAULT_PROFILE.fullName,
        username: data.username || DEFAULT_PROFILE.username,
        avatarUrl,
        bio: data.bio || '',
        gender: data.gender || '',
        age: resolvedAge,
        initials,
        memberSince,
        homeGym: {
          ...DEFAULT_PROFILE.homeGym,
          name: data.home_gym_name || DEFAULT_PROFILE.homeGym.name,
        },
        vitals: {
          ...DEFAULT_PROFILE.vitals,
          heightCm,
          weightKg,
          bmi,
          bmiStatus,
          calorieCap,
          calorieMode,
        },
        personalRecords: {
          ...DEFAULT_PROFILE.personalRecords,
          squatKg,
          squatDate,
          benchKg,
          benchDate,
          isBenchPr: benchKg > 0,
          deadliftKg,
          deadliftDate,
          totalVolumeKg,
        },
        trainingProgram: {
          ...DEFAULT_PROFILE.trainingProgram,
          primaryObjective: data.fitness_goal || DEFAULT_PROFILE.trainingProgram.primaryObjective,
          experienceLevel: data.experience_level || DEFAULT_PROFILE.trainingProgram.experienceLevel,
          frequency: data.training_frequency || DEFAULT_PROFILE.trainingProgram.frequency,
        },
      };

      inMemoryFullProfile = resolvedProfile;
      saveFullProfileCache(user.id, resolvedProfile).catch(() => {});
      return resolvedProfile;
    } catch (err) {
      console.warn('[ProfileService] Falling back to cached/default profile:', err);
      const { data: { session } } = await supabase.auth.getSession().catch(() => ({
        data: { session: null },
      }));
      if (session?.user?.id) {
        const cached =
          (inMemoryFullProfile?.id === session.user.id ? inMemoryFullProfile : null) ||
          (await readFullProfileCache(session.user.id));
        if (cached) {
          inMemoryFullProfile = cached;
          return cached;
        }
      }
      return DEFAULT_PROFILE;
    }
  },

  /**
   * Get dynamic lifetime stats computed from actual workout sessions
   */
  async getLifetimeMilestones(): Promise<{
    totalTonnageTon: number;
    totalWorkouts: number;
    totalHours: number;
  }> {
    const history = await workoutService.getWorkoutHistory(500);
    if (!history || history.length === 0) {
      return { totalTonnageTon: 0, totalWorkouts: 0, totalHours: 0 };
    }

    let totalVolumeKg = 0;
    let totalSeconds = 0;
    for (const h of history) {
      totalVolumeKg += Number(h.total_volume_kg) || 0;
      totalSeconds += Number(h.duration_seconds) || 0;
    }

    return {
      totalTonnageTon: Math.round((totalVolumeKg / 1000) * 10) / 10,
      totalWorkouts: history.length,
      totalHours: Math.round(totalSeconds / 3600),
    };
  },

  /**
   * Get dynamic consistency heatmap data for the past 12 weeks
   */
  async getHeatmapData(): Promise<{
    gridWeeks: { date: string; level: 0 | 1 | 2 }[][];
    currentStreakWeeks: number;
    totalActiveDays: number;
  }> {
    const history = await workoutService.getWorkoutHistory(500);
    const sessionMap = new Map<string, number>();
    for (const h of history) {
      const dateStr = new Date(h.started_at).toISOString().split('T')[0];
      const vol = Number(h.total_volume_kg) || 0;
      sessionMap.set(dateStr, (sessionMap.get(dateStr) || 0) + vol);
    }

    const now = new Date();
    const dayOfWeek = (now.getDay() + 6) % 7;
    const currentWeekSunday = new Date(now);
    currentWeekSunday.setDate(now.getDate() + (6 - dayOfWeek));

    const totalDays = 12 * 7;
    const startDay = new Date(currentWeekSunday);
    startDay.setDate(currentWeekSunday.getDate() - totalDays + 1);

    const gridWeeks: { date: string; level: 0 | 1 | 2 }[][] = [];
    let totalActiveDays = 0;
    let currentStreakWeeks = 0;

    for (let w = 0; w < 12; w++) {
      const weekArr: { date: string; level: 0 | 1 | 2 }[] = [];
      let weekActive = false;
      for (let d = 0; d < 7; d++) {
        const curDate = new Date(startDay);
        curDate.setDate(startDay.getDate() + (w * 7 + d));
        const key = curDate.toISOString().split('T')[0];
        const vol = sessionMap.get(key);
        let level: 0 | 1 | 2 = 0;
        if (vol !== undefined) {
          totalActiveDays++;
          weekActive = true;
          level = vol > 2500 ? 2 : 1;
        }
        weekArr.push({ date: key, level });
      }
      if (weekActive) currentStreakWeeks++;
      else currentStreakWeeks = 0;
      gridWeeks.push(weekArr);
    }

    return {
      gridWeeks,
      currentStreakWeeks,
      totalActiveDays,
    };
  },

  /**
   * Update profile fields in Supabase
   */
  async updateProfile(updates: {
    fullName?: string;
    username?: string;
    homeGym?: string;
    bio?: string;
    gender?: string;
    age?: number;
    height?: number;
    weight?: number;
    goal?: string;
    experience?: string;
    frequency?: string;
    avatarPath?: string;
    avatarUrl?: string | null;
  }): Promise<boolean> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        console.log('[ProfileService] No logged in user session, skipping cloud profile update.');
        return false;
      }

      const updatePayload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.fullName !== undefined) updatePayload.display_name = updates.fullName;
      if (updates.username !== undefined) updatePayload.username = updates.username;
      if (updates.homeGym !== undefined) updatePayload.home_gym_name = updates.homeGym;
      if (updates.bio !== undefined) updatePayload.bio = updates.bio;
      if (updates.gender !== undefined) updatePayload.gender = updates.gender;
      if (updates.age !== undefined && updates.age > 0 && updates.age < 120) {
        const birthYear = new Date().getFullYear() - Math.round(updates.age);
        updatePayload.date_of_birth = `${birthYear}-01-01`;
      }
      if (updates.height !== undefined) updatePayload.height_cm = updates.height;
      if (updates.weight !== undefined) updatePayload.weight_kg = updates.weight;
      if (updates.goal !== undefined) updatePayload.fitness_goal = updates.goal;
      if (updates.experience !== undefined) updatePayload.experience_level = updates.experience;
      if (updates.frequency !== undefined) updatePayload.training_frequency = updates.frequency;
      if (updates.avatarPath !== undefined) updatePayload.avatar_path = updates.avatarPath;

      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', user.id)
        .maybeSingle();

      const resolvedDisplayName =
        updates.fullName ||
        existingProfile?.display_name ||
        user.user_metadata?.display_name ||
        user.user_metadata?.full_name ||
        user.email?.split('@')[0] ||
        'Athlete';

      const { error } = await supabase
        .from('profiles')
        .upsert({
          id: user.id,
          display_name: resolvedDisplayName,
          ...updatePayload,
        });

      if (error) {
        console.error('[ProfileService] Failed to update profile in Supabase:', error.message);
        return false;
      }

      this.setCachedProfile(resolvedDisplayName, updates.avatarUrl ?? inMemoryAvatarUrl);

      if (updates.weight !== undefined && updates.weight > 0) {
        await supabase
          .from('body_measurements')
          .insert({
            user_id: user.id,
            weight_kg: updates.weight,
            notes: 'Updated via profile/onboarding',
          })
          .then(() => {});
      }

      if (inMemoryFullProfile) {
        inMemoryFullProfile = {
          ...inMemoryFullProfile,
          fullName: updates.fullName ?? inMemoryFullProfile.fullName,
          username: updates.username ?? inMemoryFullProfile.username,
          bio: updates.bio ?? inMemoryFullProfile.bio,
          gender: updates.gender ?? inMemoryFullProfile.gender,
          age: updates.age ?? inMemoryFullProfile.age,
          avatarUrl: updates.avatarUrl ?? inMemoryAvatarUrl ?? inMemoryFullProfile.avatarUrl,
          initials: computeProfileInitials(updates.fullName ?? inMemoryFullProfile.fullName),
          homeGym: {
            ...inMemoryFullProfile.homeGym,
            name: updates.homeGym ?? inMemoryFullProfile.homeGym.name,
          },
          vitals: {
            ...inMemoryFullProfile.vitals,
            heightCm: updates.height ?? inMemoryFullProfile.vitals.heightCm,
            weightKg: updates.weight ?? inMemoryFullProfile.vitals.weightKg,
          },
          trainingProgram: {
            ...inMemoryFullProfile.trainingProgram,
            primaryObjective: updates.goal ?? inMemoryFullProfile.trainingProgram.primaryObjective,
            experienceLevel: updates.experience ?? inMemoryFullProfile.trainingProgram.experienceLevel,
            frequency: updates.frequency ?? inMemoryFullProfile.trainingProgram.frequency,
          },
        };
      }

      return true;
    } catch (err) {
      console.error('[ProfileService] Unexpected error during updateProfile:', err);
      return false;
    }
  },

  /**
   * Upload user avatar photo to Supabase Storage ('avatars' bucket) and save path to profiles
   */
  async uploadProfileAvatar(
    imageUri: string,
    base64?: string
  ): Promise<{ path: string | null; url: string | null; error?: string }> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        await saveLocalAvatarUri('guest_user', imageUri);
        inMemoryAvatarUrl = imageUri;
        return { path: null, url: imageUri, error: 'Anda belum login. Foto hanya tersimpan lokal.' };
      }

      const result = await uploadAvatar(user.id, imageUri, base64);
      if (!result || !result.path || result.error) {
        return {
          path: null,
          url: null,
          error: result?.error || 'Gagal mengunggah foto ke Supabase Storage.',
        };
      }

      const resolvedUrl = result.publicUrl || getPublicUrl('avatars', result.path);
      await saveLocalAvatarUri(user.id, resolvedUrl);
      inMemoryAvatarUrl = resolvedUrl;

      // Preserve existing display_name in profiles table rather than overwriting with stale auth metadata
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', user.id)
        .maybeSingle();

      const currentDisplayName =
        existingProfile?.display_name ||
        inMemoryAthleteName ||
        user.user_metadata?.display_name ||
        user.user_metadata?.full_name ||
        user.email?.split('@')[0] ||
        'Athlete';

      // Persist avatar_path to profiles table immediately
      const { error: dbError } = await supabase
        .from('profiles')
        .upsert({
          id: user.id,
          display_name: currentDisplayName,
          avatar_path: result.path,
          updated_at: new Date().toISOString(),
        });

      if (dbError) {
        console.error('[ProfileService] Failed to save avatar_path to profiles:', dbError.message);
        return { path: result.path, url: resolvedUrl, error: dbError.message };
      }

      this.setCachedProfile(currentDisplayName, resolvedUrl);
      return { path: result.path, url: resolvedUrl };
    } catch (err: any) {
      console.error('[ProfileService] Failed to upload avatar:', err);
      return { path: null, url: null, error: err?.message || 'Unexpected error uploading avatar' };
    }
  },
};
