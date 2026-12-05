/**
 * Workout Service with Hybrid Architecture (Local SQLite + Supabase Sync)
 * Reference: arsitektur_full_fitness_tracking_expo_supabase.md (Section 3.2, 6.7, 6.8, 6.9, 10.2)
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { syncQueueService } from './syncQueueService';
import { WorkoutSessionSummary } from '../types/workout.types';

export interface WorkoutRoutineExercise {
  id?: string;
  name: string;
  imageUrl?: string | null;
}

export interface WorkoutRoutineItem {
  id: string;
  title: string;
  defaultExercises: string[];
  isCustom?: boolean;
}

export type CustomSplitItem = WorkoutRoutineItem;

let pendingRoutineExercises: WorkoutRoutineExercise[] | null = null;

const CUSTOM_SPLITS_CACHE_KEY = 'gymnix_custom_splits_v1';

async function readLocalCustomSplits(): Promise<CustomSplitItem[]> {
  try {
    const raw =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(CUSTOM_SPLITS_CACHE_KEY)
        : await SecureStore.getItemAsync(CUSTOM_SPLITS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

async function writeLocalCustomSplits(splits: CustomSplitItem[]): Promise<void> {
  try {
    const raw = JSON.stringify(splits);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(CUSTOM_SPLITS_CACHE_KEY, raw);
    } else {
      await SecureStore.setItemAsync(CUSTOM_SPLITS_CACHE_KEY, raw);
    }
  } catch {}
}

export interface LocalWorkoutSessionRow {
  id: string;
  user_id: string;
  title: string | null;
  started_at: string;
  completed_at: string | null;
  duration_seconds: number;
  total_volume_kg: number;
  status: 'in_progress' | 'completed' | 'cancelled';
  sync_status: 'pending' | 'synced' | 'failed';
  updated_at: string;
}

let activeSessionInMemory: LocalWorkoutSessionRow | null = null;
let activeSessionPaused = false;
let activeSessionAccumulatedSec = 0;
let activeSessionLastResumedMs = 0;
let activeSessionExercises: string[] = [];

type ActiveSessionListener = (session: LocalWorkoutSessionRow | null) => void;
const activeSessionListeners = new Set<ActiveSessionListener>();

function notifyActiveSessionChanged(session: LocalWorkoutSessionRow | null) {
  activeSessionListeners.forEach((listener) => listener(session));
}

export const workoutService = {
  subscribeActiveSession(listener: ActiveSessionListener): () => void {
    activeSessionListeners.add(listener);
    return () => {
      activeSessionListeners.delete(listener);
    };
  },

  isSessionPaused(): boolean {
    return activeSessionPaused;
  },

  getActiveSessionExercises(): string[] {
    return activeSessionExercises;
  },

  setActiveSessionExercises(exercises: string[]) {
    if (Array.isArray(exercises) && exercises.length > 0) {
      activeSessionExercises = exercises;
    }
  },

  getActiveSessionElapsedSeconds(): number {
    const active = this.getActiveSession();
    if (!active) return 0;

    if (activeSessionLastResumedMs === 0) {
      if (active.duration_seconds > 0) {
        activeSessionAccumulatedSec = active.duration_seconds;
      } else if (active.started_at) {
        const startMs = new Date(active.started_at).getTime();
        if (!Number.isNaN(startMs)) {
          activeSessionAccumulatedSec = Math.max(
            0,
            Math.floor((Date.now() - startMs) / 1000)
          );
        }
      }
      activeSessionLastResumedMs = Date.now();
    }

    if (activeSessionPaused) {
      return activeSessionAccumulatedSec;
    }

    const delta = Math.max(
      0,
      Math.floor((Date.now() - activeSessionLastResumedMs) / 1000)
    );
    return activeSessionAccumulatedSec + delta;
  },

  setSessionPaused(paused: boolean) {
    const active = this.getActiveSession();
    if (paused && !activeSessionPaused) {
      activeSessionAccumulatedSec = this.getActiveSessionElapsedSeconds();
      activeSessionPaused = true;
      if (active) {
        active.duration_seconds = activeSessionAccumulatedSec;
        const db = getDatabase();
        if (db) {
          try {
            db.runSync(
              `UPDATE local_workout_sessions SET duration_seconds = ? WHERE id = ?`,
              [activeSessionAccumulatedSec, active.id]
            );
          } catch {}
        }
      }
    } else if (!paused && activeSessionPaused) {
      activeSessionLastResumedMs = Date.now();
      activeSessionPaused = false;
    }
    notifyActiveSessionChanged(active ? { ...active } : null);
  },

  /**
   * Start a new active workout session (persisted locally in SQLite immediately)
   */
  async startSession(
    title: string = 'Full Body Workout',
    exercises?: string[]
  ): Promise<string> {
    const sessionId = `ws_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = new Date().toISOString();
    let userId = 'local_athlete';

    activeSessionPaused = false;
    activeSessionAccumulatedSec = 0;
    activeSessionLastResumedMs = Date.now();
    if (Array.isArray(exercises) && exercises.length > 0) {
      activeSessionExercises = exercises;
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) userId = user.id;
    } catch {
      // offline fallback
    }

    const newSessionRow: LocalWorkoutSessionRow = {
      id: sessionId,
      user_id: userId,
      title,
      started_at: now,
      completed_at: null,
      duration_seconds: 0,
      total_volume_kg: 0,
      status: 'in_progress',
      sync_status: 'pending',
      updated_at: now,
    };
    activeSessionInMemory = newSessionRow;

    const db = getDatabase();
    if (db) {
      try {
        // Cancel any previous stale in_progress session
        db.runSync(`UPDATE local_workout_sessions SET status = 'cancelled' WHERE status = 'in_progress'`);

        db.runSync(
          `INSERT INTO local_workout_sessions (id, user_id, title, started_at, status, sync_status, updated_at)
           VALUES (?, ?, ?, ?, 'in_progress', 'pending', ?)`,
          [sessionId, userId, title, now, now]
        );

        // Enqueue to outbox
        syncQueueService.enqueue('session', sessionId, 'INSERT', {
          id: sessionId,
          user_id: userId,
          title,
          started_at: now,
          status: 'in_progress',
        });
      } catch (err) {
        console.error('[WorkoutService] Error starting local session:', err);
      }
    }

    notifyActiveSessionChanged(newSessionRow);
    return sessionId;
  },

  /**
   * Cancel and discard an active workout session
   */
  async cancelSession(sessionId?: string): Promise<boolean> {
    activeSessionInMemory = null;
    activeSessionPaused = false;
    activeSessionAccumulatedSec = 0;
    activeSessionLastResumedMs = 0;
    activeSessionExercises = [];
    const db = getDatabase();
    if (db) {
      try {
        db.runSync(
          `UPDATE local_workout_sessions SET status = 'cancelled' WHERE status = 'in_progress' OR id = ?`,
          [sessionId || '']
        );
        if (sessionId) {
          db.runSync(
            `DELETE FROM local_workout_sets WHERE workout_log_id LIKE ?`,
            [`${sessionId}%`]
          );
        }
      } catch (err) {
        console.error('[WorkoutService] Error cancelling session:', err);
      }
    }
    notifyActiveSessionChanged(null);
    return true;
  },

  /**
   * Save or update an active set (SQLite first, then outbox)
   */
  async saveSet(params: {
    setId: string;
    logId: string;
    setNumber: number;
    weightKg: number;
    reps: number;
    completed: boolean;
  }): Promise<boolean> {
    const db = getDatabase();
    const now = new Date().toISOString();

    if (db) {
      try {
        const logParts = params.logId.split('_log_');
        const derivedSessionId =
          logParts.length > 1 && logParts[0]
            ? logParts[0]
            : activeSessionInMemory?.id || 'local_session';
        const derivedExerciseName =
          logParts.length > 1 && logParts[1] ? logParts[1] : 'exercise';

        // Ensure parent session & workout log rows exist to satisfy SQLite FOREIGN KEY constraints
        db.runSync(
          `INSERT OR IGNORE INTO local_workout_sessions (id, user_id, title, started_at, status, sync_status, updated_at)
           VALUES (?, ?, ?, ?, 'in_progress', 'pending', ?)`,
          [
            derivedSessionId,
            activeSessionInMemory?.user_id || 'local_athlete',
            activeSessionInMemory?.title || 'Workout Session',
            activeSessionInMemory?.started_at || now,
            now,
          ]
        );

        db.runSync(
          `INSERT OR IGNORE INTO local_workout_logs (id, session_id, exercise_id, exercise_name, order_index, updated_at, sync_status)
           VALUES (?, ?, ?, ?, 0, ?, 'pending')`,
          [
            params.logId,
            derivedSessionId,
            derivedExerciseName,
            derivedExerciseName,
            now,
          ]
        );

        db.runSync(
          `INSERT OR REPLACE INTO local_workout_sets (id, workout_log_id, set_number, weight_kg, reps, completed, updated_at, sync_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
          [
            params.setId,
            params.logId,
            params.setNumber,
            params.weightKg,
            params.reps,
            params.completed ? 1 : 0,
            now,
          ]
        );

        // Enqueue to outbox for Supabase synchronization
        syncQueueService.enqueue('set', params.setId, 'INSERT', {
          id: params.setId,
          workout_log_id: params.logId,
          set_number: params.setNumber,
          weight_kg: params.weightKg,
          reps: params.reps,
          completed: params.completed,
          updated_at: now,
        });

        return true;
      } catch (err) {
        console.error('[WorkoutService] Error saving local set:', err);
      }
    }
    return false;
  },

  /**
   * Synchronously fetch saved sets for an active or past session
   */
  getSessionSets(sessionId: string): {
    setId: string;
    logId: string;
    setNumber: number;
    weightKg: number;
    reps: number;
    completed: boolean;
  }[] {
    const db = getDatabase();
    if (db && sessionId) {
      try {
        const rows = db.getAllSync<any>(
          `SELECT * FROM local_workout_sets WHERE id LIKE ? OR workout_log_id LIKE ? ORDER BY set_number ASC`,
          [`${sessionId}%`, `${sessionId}%`]
        );
        return rows.map((r) => ({
          setId: r.id,
          logId: r.workout_log_id,
          setNumber: r.set_number,
          weightKg: r.weight_kg,
          reps: r.reps,
          completed: Boolean(r.completed),
        }));
      } catch (err) {
        console.warn('[WorkoutService] Error reading local sets:', err);
      }
    }
    return [];
  },

  /**
   * Log completed workout session (Local SQLite -> Sync Queue -> Supabase)
   */
  async logSession(summary: WorkoutSessionSummary): Promise<boolean> {
    const sessionId = summary.id || `ws_${Date.now()}`;
    const now = summary.finishedAt || new Date().toISOString();
    let userId = 'local_athlete';

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) userId = user.id;
    } catch {
      // offline fallback
    }

    const payload = {
      id: sessionId,
      user_id: userId,
      title: summary.title || 'Full Body Workout',
      duration_seconds: summary.durationSeconds,
      status: 'completed',
      completed_at: now,
      notes: `Completed ${summary.completedSetsCount} sets with volume ${summary.totalVolumeKg ?? 0} kg`,
    };

    activeSessionInMemory = null;
    activeSessionPaused = false;
    activeSessionAccumulatedSec = 0;
    activeSessionLastResumedMs = 0;
    activeSessionExercises = [];
    notifyActiveSessionChanged(null);

    // 1. Write to local SQLite
    const db = getDatabase();
    if (db) {
      try {
        db.runSync(
          `INSERT INTO local_workout_sessions (id, user_id, title, started_at, completed_at, duration_seconds, total_volume_kg, status, sync_status, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', 'pending', ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             completed_at = excluded.completed_at,
             duration_seconds = excluded.duration_seconds,
             total_volume_kg = excluded.total_volume_kg,
             status = 'completed',
             sync_status = 'pending',
             updated_at = excluded.updated_at`,
          [
            sessionId,
            userId,
            payload.title,
            new Date(Date.now() - summary.durationSeconds * 1000).toISOString(),
            now,
            summary.durationSeconds,
            summary.totalVolumeKg || 0,
            now,
          ]
        );
      } catch (err) {
        console.error('[WorkoutService] Error updating local session:', err);
      }
    }

    // 2. Enqueue to Outbox
    syncQueueService.enqueue('session', sessionId, 'INSERT', payload);

    // 3. Trigger immediate sync (opportunistic)
    syncQueueService.processQueue().catch((e) => {
      console.log('[WorkoutService] Queued for later sync:', e);
    });

    return true;
  },

  /**
   * Fetch recent workout history for user (Merged from SQLite & Supabase)
   */
  async getWorkoutHistory(limit: number = 20) {
    let localRows: any[] = [];
    const db = getDatabase();
    if (db) {
      try {
        localRows = db.getAllSync(
          `SELECT * FROM local_workout_sessions WHERE status = 'completed' ORDER BY started_at DESC LIMIT ?`,
          [limit]
        );
      } catch (err) {
        console.warn('[WorkoutService] Could not read local sessions:', err);
      }
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return localRows;

      const { data, error } = await supabase
        .from('workout_sessions')
        .select('*')
        .eq('user_id', user.id)
        .order('started_at', { ascending: false })
        .limit(limit);

      if (error || !data) return localRows;

      // Merge and deduplicate by ID without losing local volume metrics
      const map = new Map<string, any>();
      localRows.forEach((r) => map.set(r.id, r));
      data.forEach((r) => {
        const existing = map.get(r.id);
        const notesVolMatch = typeof r.notes === 'string'
          ? r.notes.match(/volume\s+(\d+(?:\.\d+)?)\s*kg/i)
          : null;
        const parsedNotesVol = notesVolMatch ? Number(notesVolMatch[1]) : undefined;
        map.set(r.id, {
          ...existing,
          ...r,
          total_volume_kg:
            (r as Record<string, any>).total_volume_kg ??
            existing?.total_volume_kg ??
            parsedNotesVol ??
            0,
        });
      });

      return Array.from(map.values()).sort(
        (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
      );
    } catch {
      return localRows;
    }
  },

  /**
   * Check for currently in-progress active workout
   */
  getActiveSession(): LocalWorkoutSessionRow | null {
    const db = getDatabase();
    if (db) {
      try {
        const row = db.getFirstSync<LocalWorkoutSessionRow>(
          `SELECT * FROM local_workout_sessions WHERE status = 'in_progress' ORDER BY started_at DESC LIMIT 1`
        );
        if (row) return row;
      } catch {
        // fallback to in-memory
      }
    }
    return activeSessionInMemory?.status === 'in_progress' ? activeSessionInMemory : null;
  },

  /**
   * Fetch active workout plans from Supabase or local templates
   */
  async getWorkoutPlans() {
    try {
      const { data: { user } } = await supabase.auth.getUser();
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

  /**
   * Bridge for passing selected exercises from Exercise List back to Add Routine screen
   */
  setPendingRoutineExercises(items: WorkoutRoutineExercise[]) {
    pendingRoutineExercises = items;
  },

  consumePendingRoutineExercises(): WorkoutRoutineExercise[] | null {
    const items = pendingRoutineExercises;
    pendingRoutineExercises = null;
    return items;
  },

  /**
   * Get workout routines (merged from Supabase workout_plans & local storage)
   */
  async getCustomSplits(): Promise<WorkoutRoutineItem[]> {
    const localRoutines = await readLocalCustomSplits();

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

        if (data && data.length > 0) {
          const remoteRoutines: WorkoutRoutineItem[] = data.map((row: any) => {
            let exercisesList: string[] = [];
            if (row.description) {
              try {
                const meta = JSON.parse(row.description);
                if (Array.isArray(meta?.exercises) && meta.exercises.length > 0) {
                  exercisesList = meta.exercises;
                } else if (Array.isArray(meta?.defaultExercises) && meta.defaultExercises.length > 0) {
                  exercisesList = meta.defaultExercises;
                }
              } catch {
                exercisesList = [];
              }
            }
            return {
              id: row.id,
              title: row.name,
              defaultExercises: exercisesList,
              isCustom: true,
            };
          });

          const mergedMap = new Map<string, WorkoutRoutineItem>();
          for (const item of remoteRoutines) mergedMap.set(item.id, item);
          for (const item of localRoutines) {
            if (!mergedMap.has(item.id)) mergedMap.set(item.id, item);
          }

          const merged = Array.from(mergedMap.values());
          await writeLocalCustomSplits(merged);
          return merged;
        }
      }
    } catch {
      // offline fallback
    }

    return localRoutines;
  },

  /**
   * Create and save a new workout routine to local cache & Supabase workout_plans
   */
  async createCustomSplit(input: {
    title: string;
    defaultExercises: string[];
    exerciseIds?: string[];
  }): Promise<WorkoutRoutineItem> {
    const newRoutine: WorkoutRoutineItem = {
      id: `routine_${Date.now()}`,
      title: input.title.trim(),
      defaultExercises: input.defaultExercises,
      isCustom: true,
    };

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('workout_plans')
          .insert({
            user_id: user.id,
            name: newRoutine.title,
            description: JSON.stringify({
              exercises: newRoutine.defaultExercises,
            }),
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
      }
    } catch {
      // keep local id
    }

    const existing = await readLocalCustomSplits();
    const updated = [newRoutine, ...existing];
    await writeLocalCustomSplits(updated);
    return newRoutine;
  },

  /**
   * Update an existing workout routine in local cache & Supabase workout_plans
   */
  async updateCustomSplit(input: {
    id: string;
    title: string;
    defaultExercises: string[];
    exerciseIds?: string[];
  }): Promise<WorkoutRoutineItem> {
    const trimmedTitle = input.title.trim();
    const updatedRoutine: WorkoutRoutineItem = {
      id: input.id,
      title: trimmedTitle,
      defaultExercises: input.defaultExercises,
      isCustom: true,
    };

    const existing = await readLocalCustomSplits();
    const updatedList = existing.map((item) =>
      item.id === input.id ? updatedRoutine : item
    );
    await writeLocalCustomSplits(updatedList);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && !input.id.startsWith('split_') && !input.id.startsWith('routine_')) {
        await supabase
          .from('workout_plans')
          .update({
            name: trimmedTitle,
            description: JSON.stringify({
              exercises: input.defaultExercises,
            }),
          })
          .eq('id', input.id)
          .eq('user_id', user.id);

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
      }
    } catch {
      // ignore offline error
    }

    return updatedRoutine;
  },

  /**
   * Delete a workout routine
   */
  async deleteCustomSplit(id: string): Promise<void> {
    const existing = await readLocalCustomSplits();
    const updated = existing.filter((s) => s.id !== id);
    await writeLocalCustomSplits(updated);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user && !id.startsWith('split_') && !id.startsWith('routine_')) {
        await supabase
          .from('workout_plans')
          .update({ is_archived: true })
          .eq('id', id)
          .eq('user_id', user.id);
      }
    } catch {
      // ignore offline error
    }
  },
};
