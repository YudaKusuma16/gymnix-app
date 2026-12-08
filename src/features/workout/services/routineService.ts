import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { isValidUuid } from '@/utils/uuid';
import { GUEST_USER_ID } from '@/features/workout/services/workoutSyncHelpers';
import type {
  WorkoutRoutineExercise,
  WorkoutRoutineItem,
} from '@/features/workout/types/workout.types';

const LEGACY_CUSTOM_SPLITS_KEY = 'gymnix_custom_splits_v1';
let pendingRoutineExercises: WorkoutRoutineExercise[] | null = null;

function getCustomSplitsCacheKey(userId: string): string {
  const safeId = (userId || GUEST_USER_ID).replace(/[^A-Za-z0-9._-]/g, '_');
  return `gymnix_custom_splits_v2_${safeId}`;
}

export async function readLocalCustomSplits(userId: string): Promise<WorkoutRoutineItem[]> {
  const key = getCustomSplitsCacheKey(userId);
  try {
    const raw =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(key)
        : await SecureStore.getItemAsync(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage read error
  }
  return [];
}

async function writeLocalCustomSplits(
  userId: string,
  splits: WorkoutRoutineItem[]
): Promise<void> {
  const key = getCustomSplitsCacheKey(userId);
  try {
    const raw = JSON.stringify(splits);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(key, raw);
    } else {
      await SecureStore.setItemAsync(key, raw);
    }
  } catch {
    // ignore storage write error
  }
}

async function migrateLegacyRoutinesToUser(userId: string): Promise<void> {
  if (!userId || userId === GUEST_USER_ID) return;
  try {
    const legacyRaw =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(LEGACY_CUSTOM_SPLITS_KEY)
        : await SecureStore.getItemAsync(LEGACY_CUSTOM_SPLITS_KEY);
    if (!legacyRaw) return;

    const legacyParsed = JSON.parse(legacyRaw);
    if (Array.isArray(legacyParsed) && legacyParsed.length > 0) {
      const current = await readLocalCustomSplits(userId);
      const mergedMap = new Map<string, WorkoutRoutineItem>();
      for (const item of current) mergedMap.set(item.id, item);
      for (const item of legacyParsed) {
        if (item?.id && !mergedMap.has(item.id)) {
          mergedMap.set(item.id, item);
        }
      }
      await writeLocalCustomSplits(userId, Array.from(mergedMap.values()));
    }

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.removeItem(LEGACY_CUSTOM_SPLITS_KEY);
    } else {
      await SecureStore.deleteItemAsync(LEGACY_CUSTOM_SPLITS_KEY);
    }
  } catch {
    // ignore legacy migration error
  }
}

function parseExercisesFromDescription(description: string | null): {
  isRoutine: boolean;
  exercises: string[];
} {
  if (!description) return { isRoutine: true, exercises: [] };
  try {
    const meta = JSON.parse(description);
    if (meta?.type === 'meal_plan' || meta?.type === 'ai_chat') {
      return { isRoutine: false, exercises: [] };
    }
    if (Array.isArray(meta?.exercises) && meta.exercises.length > 0) {
      return { isRoutine: true, exercises: meta.exercises };
    }
    if (Array.isArray(meta?.defaultExercises) && meta.defaultExercises.length > 0) {
      return { isRoutine: true, exercises: meta.defaultExercises };
    }
    return { isRoutine: true, exercises: [] };
  } catch {
    return { isRoutine: true, exercises: [] };
  }
}

export function createRoutineService(resolveActiveUserId: () => Promise<string>) {
  return {
    async getWorkoutPlans() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data } = await supabase
            .from('workout_plans')
            .select('*')
            .eq('user_id', user.id)
            .eq('is_archived', false)
            .order('created_at', { ascending: false });

          if (data && data.length > 0) return data;
        }
      } catch {
        // offline fallback
      }
      return [];
    },

    setPendingRoutineExercises(items: WorkoutRoutineExercise[]) {
      pendingRoutineExercises = items;
    },

    consumePendingRoutineExercises(): WorkoutRoutineExercise[] | null {
      const items = pendingRoutineExercises;
      pendingRoutineExercises = null;
      return items;
    },

    async getCustomSplits(): Promise<WorkoutRoutineItem[]> {
      const userId = await resolveActiveUserId();
      if (userId !== GUEST_USER_ID) {
        await migrateLegacyRoutinesToUser(userId);
      }
      const localRoutines = await readLocalCustomSplits(userId);

      if (userId === GUEST_USER_ID) {
        return localRoutines;
      }

      try {
        const { data, error } = await supabase
          .from('workout_plans')
          .select('*')
          .eq('user_id', userId)
          .eq('is_archived', false)
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          const remoteRoutines: WorkoutRoutineItem[] = [];
          for (const row of data as any[]) {
            const parsed = parseExercisesFromDescription(row.description);
            if (!parsed.isRoutine) continue;
            remoteRoutines.push({
              id: row.id,
              title: row.name,
              defaultExercises: parsed.exercises,
              isCustom: true,
            });
          }

          const mergedMap = new Map<string, WorkoutRoutineItem>();
          const remoteTitles = new Set(
            remoteRoutines.map((r) => r.title.trim().toLowerCase())
          );
          for (const item of remoteRoutines) mergedMap.set(item.id, item);

          for (const item of localRoutines) {
            const isUnsyncedLocal =
              item.id.startsWith('routine_') ||
              item.id.startsWith('split_') ||
              !isValidUuid(item.id);
            if (!isUnsyncedLocal || mergedMap.has(item.id)) continue;

            if (!remoteTitles.has(item.title.trim().toLowerCase())) {
              try {
                const { data: inserted } = await supabase
                  .from('workout_plans')
                  .insert({
                    user_id: userId,
                    name: item.title,
                    description: JSON.stringify({ exercises: item.defaultExercises }),
                    is_archived: false,
                  })
                  .select('*')
                  .maybeSingle();

                if (inserted?.id) {
                  mergedMap.set(inserted.id, { ...item, id: inserted.id });
                  continue;
                }
              } catch {
                // keep local item
              }
            }
            mergedMap.set(item.id, item);
          }

          const merged = Array.from(mergedMap.values());
          await writeLocalCustomSplits(userId, merged);
          return merged;
        }
      } catch {
        // offline fallback
      }

      return localRoutines;
    },

    async createCustomSplit(input: {
      title: string;
      defaultExercises: string[];
      exerciseIds?: string[];
    }): Promise<WorkoutRoutineItem> {
      const userId = await resolveActiveUserId();
      const newRoutine: WorkoutRoutineItem = {
        id: `routine_${Date.now()}`,
        title: input.title.trim(),
        defaultExercises: input.defaultExercises,
        isCustom: true,
      };

      if (userId !== GUEST_USER_ID) {
        try {
          const { data } = await supabase
            .from('workout_plans')
            .insert({
              user_id: userId,
              name: newRoutine.title,
              description: JSON.stringify({ exercises: newRoutine.defaultExercises }),
              is_archived: false,
            })
            .select('*')
            .maybeSingle();

          if (data?.id) {
            newRoutine.id = data.id;

            if (Array.isArray(input.exerciseIds) && input.exerciseIds.length > 0) {
              const planItems = input.exerciseIds.map((exId, idx) => ({
                plan_id: data.id,
                exercise_id: exId,
                order_index: idx,
              }));
              await supabase
                .from('workout_plan_items')
                .insert(planItems)
                .then(() => {});
            }
          }
        } catch {
          // keep local id
        }
      }

      const existing = await readLocalCustomSplits(userId);
      await writeLocalCustomSplits(userId, [newRoutine, ...existing]);
      return newRoutine;
    },

    async updateCustomSplit(input: {
      id: string;
      title: string;
      defaultExercises: string[];
      exerciseIds?: string[];
    }): Promise<WorkoutRoutineItem> {
      const userId = await resolveActiveUserId();
      const trimmedTitle = input.title.trim();
      const updatedRoutine: WorkoutRoutineItem = {
        id: input.id,
        title: trimmedTitle,
        defaultExercises: input.defaultExercises,
        isCustom: true,
      };

      const existing = await readLocalCustomSplits(userId);
      await writeLocalCustomSplits(
        userId,
        existing.map((item) => (item.id === input.id ? updatedRoutine : item))
      );

      if (
        userId !== GUEST_USER_ID &&
        !input.id.startsWith('split_') &&
        !input.id.startsWith('routine_')
      ) {
        try {
          await supabase
            .from('workout_plans')
            .update({
              name: trimmedTitle,
              description: JSON.stringify({ exercises: input.defaultExercises }),
            })
            .eq('id', input.id)
            .eq('user_id', userId);

          if (Array.isArray(input.exerciseIds)) {
            await supabase
              .from('workout_plan_items')
              .delete()
              .eq('plan_id', input.id)
              .then(() => {});

            if (input.exerciseIds.length > 0) {
              const planItems = input.exerciseIds.map((exId, idx) => ({
                plan_id: input.id,
                exercise_id: exId,
                order_index: idx,
              }));
              await supabase
                .from('workout_plan_items')
                .insert(planItems)
                .then(() => {});
            }
          }
        } catch {
          // ignore offline error
        }
      }

      return updatedRoutine;
    },

    async deleteCustomSplit(id: string): Promise<void> {
      const userId = await resolveActiveUserId();
      const existing = await readLocalCustomSplits(userId);
      await writeLocalCustomSplits(
        userId,
        existing.filter((s) => s.id !== id)
      );

      if (userId !== GUEST_USER_ID && !id.startsWith('split_') && !id.startsWith('routine_')) {
        try {
          await supabase
            .from('workout_plans')
            .update({ is_archived: true })
            .eq('id', id)
            .eq('user_id', userId);
        } catch {
          // ignore offline error
        }
      }
    },
  };
}
