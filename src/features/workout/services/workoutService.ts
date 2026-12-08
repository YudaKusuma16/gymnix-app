/**
 * Workout Service with Hybrid Architecture (Local SQLite + Supabase Sync)
 * Reference: arsitektur_full_fitness_tracking_expo_supabase.md (Section 3.2, 6.7, 6.8, 6.9, 10.2)
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { generateUuidV4, isValidUuid, toDeterministicUuid } from '@/utils/uuid';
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

export const GUEST_USER_ID = 'guest_local';
const LEGACY_LOCAL_USER_ID = 'local_athlete';
const LEGACY_CUSTOM_SPLITS_KEY = 'gymnix_custom_splits_v1';
let currentUserId: string = GUEST_USER_ID;
const enqueuedCloudLogs = new Set<string>();

function resolveExerciseIdForCloud(exerciseName: string): string {
  const cached = exerciseService.getCachedSync();
  const normalized = (exerciseName || '').trim().toLowerCase();
  if (normalized && normalized !== 'primary' && normalized !== 'exercise') {
    const exact = cached.find((e) => e.name.toLowerCase() === normalized);
    if (exact?.id) return exact.id;
    const partial = cached.find(
      (e) =>
        e.name.toLowerCase().includes(normalized) ||
        normalized.includes(e.name.toLowerCase())
    );
    if (partial?.id) return partial.id;
  }
  return cached[0]?.id || '0001';
}

async function maybeSyncPersonalRecord(
  userId: string,
  exerciseName: string,
  weightKg: number,
  achievedAt?: string
): Promise<void> {
  if (!userId || userId === GUEST_USER_ID || weightKg <= 0) return;
  const normalized = (exerciseName || '').trim().toLowerCase();
  if (!normalized || normalized === 'primary' || normalized === 'exercise') return;

  try {
    let cached = exerciseService.getCachedSync();
    if (cached.length === 0) {
      cached = await exerciseService.getAll().catch(() => []);
    }
    const matched =
      cached.find((e) => e.name.toLowerCase() === normalized) ||
      cached.find(
        (e) =>
          e.name.toLowerCase().includes(normalized) ||
          normalized.includes(e.name.toLowerCase())
      );
    if (!matched?.id) return;

    const { data: existing } = await supabase
      .from('personal_records')
      .select('id, record_value')
      .eq('user_id', userId)
      .eq('exercise_id', matched.id)
      .eq('record_type', 'max_weight')
      .maybeSingle();

    const ts = achievedAt || new Date().toISOString();
    if (existing) {
      if (weightKg > Number(existing.record_value)) {
        await supabase
          .from('personal_records')
          .update({
            record_value: weightKg,
            unit: 'kg',
            achieved_at: ts,
          })
          .eq('id', existing.id);
      }
    } else {
      await supabase.from('personal_records').insert({
        id: toDeterministicUuid(`pr_${userId}_${matched.id}_max_weight`),
        user_id: userId,
        exercise_id: matched.id,
        record_type: 'max_weight',
        record_value: weightKg,
        unit: 'kg',
        achieved_at: ts,
      });
    }
  } catch {
    // non-fatal offline fallback
  }
}

async function syncSessionLogsAndSetsToSupabase(
  db: ReturnType<typeof getDatabase>,
  sessionId: string,
  userId: string
): Promise<void> {
  if (!db || userId === GUEST_USER_ID) return;
  try {
    const localSets = db.getAllSync<any>(
      `SELECT * FROM local_workout_sets WHERE id LIKE ? OR workout_log_id LIKE ? ORDER BY set_number ASC`,
      [`${sessionId}%`, `${sessionId}%`]
    );
    if (localSets.length === 0) return;

    const logMap = new Map<
      string,
      { id: string; session_id: string; exercise_id: string; order_index: number; notes: string }
    >();
    let orderIdx = 0;
    for (const s of localSets) {
      const rawLogId = String(s.workout_log_id || `${sessionId}_log_primary`);
      if (!logMap.has(rawLogId)) {
        const parts = rawLogId.split('_log_');
        const exName = parts[1] || 'primary';
        logMap.set(rawLogId, {
          id: toDeterministicUuid(rawLogId),
          session_id: toDeterministicUuid(sessionId),
          exercise_id: resolveExerciseIdForCloud(exName),
          order_index: orderIdx++,
          notes: exName,
        });
      }
    }

    const logsPayload = Array.from(logMap.values());
    const { error: logErr } = await supabase.from('workout_logs').upsert(logsPayload);
    if (!logErr) {
      const setsPayload = localSets.map((s: any) => ({
        id: toDeterministicUuid(String(s.id)),
        workout_log_id: toDeterministicUuid(
          String(s.workout_log_id || `${sessionId}_log_primary`)
        ),
        set_number: Number(s.set_number) || 1,
        weight_kg: Number(s.weight_kg) || 0,
        reps: Number(s.reps) || 0,
        completed: Boolean(s.completed),
        updated_at: s.updated_at || new Date().toISOString(),
      }));
      await supabase.from('workout_sets').upsert(setsPayload);
    }
  } catch {
    // non-fatal offline fallback
  }
}

function getCustomSplitsCacheKey(userId: string): string {
  const safeId = (userId || GUEST_USER_ID).replace(/[^A-Za-z0-9._-]/g, '_');
  return `gymnix_custom_splits_v2_${safeId}`;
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
      const mergedMap = new Map<string, CustomSplitItem>();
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
  } catch {}
}

function claimLegacyLocalSessionsForUser(userId: string): void {
  if (!userId || userId === GUEST_USER_ID) return;
  const db = getDatabase();
  if (!db) return;
  try {
    db.runSync(
      `UPDATE local_workout_sessions SET user_id = ?, sync_status = CASE WHEN sync_status = 'synced' THEN 'synced' ELSE 'pending' END WHERE user_id = ?`,
      [userId, LEGACY_LOCAL_USER_ID]
    );
  } catch {}
}

async function backfillUnsyncedSessionsToSupabase(userId: string): Promise<void> {
  if (!userId || userId === GUEST_USER_ID) return;
  const db = getDatabase();
  if (!db) return;

  try {
    const unsyncedRows = db.getAllSync<LocalWorkoutSessionRow>(
      `SELECT * FROM local_workout_sessions WHERE user_id = ? AND status = 'completed' AND sync_status != 'synced' ORDER BY started_at ASC LIMIT 50`,
      [userId]
    );
    if (!unsyncedRows || unsyncedRows.length === 0) return;

    const sessionsPayload = unsyncedRows.map((row) => ({
      id: toDeterministicUuid(row.id),
      user_id: userId,
      title: row.title || 'Workout Session',
      started_at: row.started_at || row.completed_at || row.updated_at,
      completed_at: row.completed_at || row.updated_at || row.started_at,
      duration_seconds: Number(row.duration_seconds) || 0,
      status: 'completed' as const,
      notes: `Completed workout with volume ${Number(row.total_volume_kg) || 0} kg`,
    }));

    const { error: sessErr } = await supabase
      .from('workout_sessions')
      .upsert(sessionsPayload);
    if (sessErr) {
      console.warn('[WorkoutService] Session backfill warning:', sessErr.message);
      return;
    }

    // Backfill associated workout_logs & workout_sets for each synced session
    for (const row of unsyncedRows) {
      try {
        await syncSessionLogsAndSetsToSupabase(db, row.id, userId);

        db.runSync(
          `UPDATE local_workout_sessions SET sync_status = 'synced' WHERE id = ?`,
          [row.id]
        );
      } catch {}
    }
  } catch (err) {
    console.warn('[WorkoutService] Backfill skipped (offline):', err);
  }
}

async function readLocalCustomSplits(userId: string): Promise<CustomSplitItem[]> {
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
  } catch {}
  return [];
}

async function writeLocalCustomSplits(
  userId: string,
  splits: CustomSplitItem[]
): Promise<void> {
  const key = getCustomSplitsCacheKey(userId);
  try {
    const raw = JSON.stringify(splits);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(key, raw);
    } else {
      await SecureStore.setItemAsync(key, raw);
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

function readActiveSessionForUser(userId: string): LocalWorkoutSessionRow | null {
  const db = getDatabase();
  if (db) {
    try {
      const row = db.getFirstSync<LocalWorkoutSessionRow>(
        `SELECT * FROM local_workout_sessions WHERE status = 'in_progress' AND user_id = ? ORDER BY started_at DESC LIMIT 1`,
        [userId]
      );
      if (row) return row;
    } catch {
      // fallback to in-memory
    }
  }
  return activeSessionInMemory?.status === 'in_progress' &&
    activeSessionInMemory.user_id === userId
    ? activeSessionInMemory
    : null;
}

function applyUserScope(userId: string | null): string {
  const nextUserId = userId || GUEST_USER_ID;
  const changed = currentUserId !== nextUserId;
  currentUserId = nextUserId;

  if (nextUserId !== GUEST_USER_ID) {
    claimLegacyLocalSessionsForUser(nextUserId);
  }

  if (changed || (activeSessionInMemory && activeSessionInMemory.user_id !== nextUserId)) {
    if (activeSessionInMemory?.user_id !== nextUserId) {
      activeSessionInMemory = null;
    }
    activeSessionPaused = false;
    activeSessionAccumulatedSec = 0;
    activeSessionLastResumedMs = 0;
    activeSessionExercises = [];
  }

  if (changed) {
    notifyActiveSessionChanged(readActiveSessionForUser(nextUserId));
  }
  return nextUserId;
}

async function resolveActiveUserId(): Promise<string> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return applyUserScope(session?.user?.id ?? null);
  } catch {
    return currentUserId || GUEST_USER_ID;
  }
}

export interface ExerciseHistorySet {
  setNumber: number;
  weightKg: number;
  reps: number;
  completed: boolean;
  e1rm: number;
}

export interface ExerciseHistorySession {
  sessionId: string;
  sessionTitle: string;
  dateIso: string;
  dateLabel: string;
  bestE1rm: number;
  sets: ExerciseHistorySet[];
}

export interface ExerciseHistoryStats {
  bestE1rmKg: number | null;
  heaviestKg: number | null;
  workoutsCount: number;
  lastDoneLabel: string;
  sessions: ExerciseHistorySession[];
}

function calculateEpleyE1rm(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30));
}

function formatShortMonthDateYear(input?: string): string {
  if (!input) return 'Never';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return 'Never';
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export const workoutService = {
  getCurrentUserId(): string {
    return currentUserId;
  },

  setUserScope(userId: string | null): string {
    const next = applyUserScope(userId);
    notifyActiveSessionChanged(readActiveSessionForUser(next));
    return next;
  },

  async syncCurrentUserScope(): Promise<string> {
    return resolveActiveUserId();
  },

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
    const sessionId = generateUuidV4();
    const now = new Date().toISOString();
    const userId = await resolveActiveUserId();

    activeSessionPaused = false;
    activeSessionAccumulatedSec = 0;
    activeSessionLastResumedMs = Date.now();
    if (Array.isArray(exercises) && exercises.length > 0) {
      activeSessionExercises = exercises;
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
        // Cancel any previous stale in_progress session belonging to this user scope only
        db.runSync(
          `UPDATE local_workout_sessions SET status = 'cancelled' WHERE status = 'in_progress' AND user_id = ?`,
          [userId]
        );

        db.runSync(
          `INSERT INTO local_workout_sessions (id, user_id, title, started_at, status, sync_status, updated_at)
           VALUES (?, ?, ?, ?, 'in_progress', 'pending', ?)`,
          [sessionId, userId, title, now, now]
        );

        // Enqueue to outbox only for authenticated cloud users
        if (userId !== GUEST_USER_ID) {
          syncQueueService.enqueue('session', sessionId, 'INSERT', {
            id: toDeterministicUuid(sessionId),
            user_id: userId,
            title,
            started_at: now,
            status: 'in_progress',
          });
          syncQueueService.processQueue().catch(() => {});
        }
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
    const userId = await resolveActiveUserId();
    activeSessionInMemory = null;
    activeSessionPaused = false;
    activeSessionAccumulatedSec = 0;
    activeSessionLastResumedMs = 0;
    activeSessionExercises = [];
    const db = getDatabase();
    if (db) {
      try {
        db.runSync(
          `UPDATE local_workout_sessions SET status = 'cancelled' WHERE (status = 'in_progress' AND user_id = ?) OR id = ?`,
          [userId, sessionId || '']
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

        const ownerUserId = activeSessionInMemory?.user_id || currentUserId || GUEST_USER_ID;

        // Ensure parent session & workout log rows exist to satisfy SQLite FOREIGN KEY constraints
        db.runSync(
          `INSERT OR IGNORE INTO local_workout_sessions (id, user_id, title, started_at, status, sync_status, updated_at)
           VALUES (?, ?, ?, ?, 'in_progress', 'pending', ?)`,
          [
            derivedSessionId,
            ownerUserId,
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

        // Enqueue parent workout_log + workout_set to outbox for Supabase synchronization when authenticated
        if (ownerUserId !== GUEST_USER_ID) {
          const cloudLogId = toDeterministicUuid(params.logId);
          const cloudSessionId = toDeterministicUuid(derivedSessionId);
          if (!enqueuedCloudLogs.has(cloudLogId)) {
            enqueuedCloudLogs.add(cloudLogId);
            syncQueueService.enqueue('log', params.logId, 'INSERT', {
              id: cloudLogId,
              session_id: cloudSessionId,
              exercise_id: resolveExerciseIdForCloud(derivedExerciseName),
              order_index: 0,
              notes: derivedExerciseName,
            });
          }

          syncQueueService.enqueue('set', params.setId, 'INSERT', {
            id: toDeterministicUuid(params.setId),
            workout_log_id: cloudLogId,
            set_number: params.setNumber,
            weight_kg: params.weightKg,
            reps: params.reps,
            completed: params.completed,
            updated_at: now,
          });

          if (params.completed && params.weightKg > 0) {
            maybeSyncPersonalRecord(
              ownerUserId,
              derivedExerciseName,
              params.weightKg,
              now
            ).catch(() => {});
          }
        }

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
    const sessionId = summary.id || generateUuidV4();
    const now = summary.finishedAt || new Date().toISOString();
    const userId = await resolveActiveUserId();
    const db = getDatabase();

    let startedAt = new Date(
      Date.now() - (summary.durationSeconds || 0) * 1000
    ).toISOString();
    if (db) {
      try {
        const existingRow = db.getFirstSync<{ started_at: string }>(
          `SELECT started_at FROM local_workout_sessions WHERE id = ?`,
          [sessionId]
        );
        if (existingRow?.started_at) {
          startedAt = existingRow.started_at;
        }
      } catch {}
    }

    const cloudSessionId = toDeterministicUuid(sessionId);
    const payload = {
      id: cloudSessionId,
      user_id: userId,
      title: summary.title || 'Full Body Workout',
      started_at: startedAt,
      duration_seconds: summary.durationSeconds,
      status: 'completed' as const,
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
    if (db) {
      try {
        db.runSync(
          `INSERT INTO local_workout_sessions (id, user_id, title, started_at, completed_at, duration_seconds, total_volume_kg, status, sync_status, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', 'pending', ?)
           ON CONFLICT(id) DO UPDATE SET
             user_id = excluded.user_id,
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
            startedAt,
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

    // 2. Sync to Supabase when authenticated (direct upsert + outbox queue fallback)
    if (userId !== GUEST_USER_ID) {
      try {
        const { error } = await supabase
          .from('workout_sessions')
          .upsert(payload);
        if (!error && db) {
          await syncSessionLogsAndSetsToSupabase(db, sessionId, userId);
          db.runSync(
            `UPDATE local_workout_sessions SET sync_status = 'synced' WHERE id = ?`,
            [sessionId]
          );
        } else if (error) {
          syncQueueService.enqueue('session', sessionId, 'INSERT', payload);
        }
      } catch {
        syncQueueService.enqueue('session', sessionId, 'INSERT', payload);
      }

      syncQueueService.processQueue().catch((e) => {
        console.log('[WorkoutService] Queued for later sync:', e);
      });
    }

    return true;
  },

  /**
   * Update a completed workout session's title and per-set logs
   */
  async updateWorkoutSession(input: {
    id: string;
    title: string;
    groups: {
      exerciseName: string;
      sets: { setNumber: number; weightKg: number; reps: number; completed: boolean }[];
    }[];
  }): Promise<{ totalVolumeKg: number; completedSetsCount: number }> {
    const trimmedTitle = input.title.trim() || 'Workout Session';
    const completedSets = input.groups.flatMap((g) => g.sets).filter((s) => s.completed);
    const totalVolumeKg = completedSets.reduce(
      (sum, s) => sum + (Number(s.weightKg) || 0) * (Number(s.reps) || 0),
      0
    );
    const completedSetsCount = completedSets.length;
    const now = new Date().toISOString();
    const userId = await resolveActiveUserId();
    const db = getDatabase();

    if (db) {
      try {
        db.runSync(
          `UPDATE local_workout_sessions
           SET title = ?, total_volume_kg = ?, sync_status = 'pending', updated_at = ?
           WHERE id = ?`,
          [trimmedTitle, totalVolumeKg, now, input.id]
        );

        db.runSync(
          `DELETE FROM local_workout_sets WHERE id LIKE ? OR workout_log_id LIKE ?`,
          [`${input.id}%`, `${input.id}%`]
        );

        for (const group of input.groups) {
          for (const s of group.sets) {
            const setId = `${input.id}_${group.exerciseName}_set_${s.setNumber}`;
            const logId = `${input.id}_log_${group.exerciseName}`;
            db.runSync(
              `INSERT OR REPLACE INTO local_workout_sets (id, workout_log_id, set_number, weight_kg, reps, completed, updated_at, sync_status)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
              [
                setId,
                logId,
                s.setNumber,
                Number(s.weightKg) || 0,
                Number(s.reps) || 0,
                s.completed ? 1 : 0,
                now,
              ]
            );
          }
        }
      } catch (err) {
        console.error('[WorkoutService] Error updating workout session:', err);
      }
    }

    if (userId !== GUEST_USER_ID) {
      try {
        const cloudSessionId = toDeterministicUuid(input.id);
        const notes = `Completed ${completedSetsCount} sets with volume ${totalVolumeKg} kg`;
        await supabase
          .from('workout_sessions')
          .update({ title: trimmedTitle, notes })
          .eq('id', cloudSessionId)
          .eq('user_id', userId);
      } catch {
        // ignore offline error
      }
    }

    return { totalVolumeKg, completedSetsCount };
  },

  /**
   * Delete a completed workout session and its local sets
   */
  async deleteWorkoutSession(sessionId: string): Promise<void> {
    const userId = await resolveActiveUserId();
    const db = getDatabase();

    if (db) {
      try {
        db.runSync(
          `DELETE FROM local_workout_sets WHERE id LIKE ? OR workout_log_id LIKE ?`,
          [`${sessionId}%`, `${sessionId}%`]
        );
        db.runSync(`DELETE FROM local_workout_sessions WHERE id = ?`, [sessionId]);
      } catch (err) {
        console.error('[WorkoutService] Error deleting workout session:', err);
      }
    }

    if (userId !== GUEST_USER_ID) {
      try {
        const cloudSessionId = toDeterministicUuid(sessionId);
        await supabase
          .from('workout_sessions')
          .delete()
          .eq('id', cloudSessionId)
          .eq('user_id', userId);
      } catch {
        // ignore offline error
      }
    }
  },

  /**
   * Fetch recent workout history for current user scope (Merged from SQLite & Supabase)
   */
  async getWorkoutHistory(limit: number = 20) {
    const userId = await resolveActiveUserId();

    if (userId !== GUEST_USER_ID) {
      claimLegacyLocalSessionsForUser(userId);
      await backfillUnsyncedSessionsToSupabase(userId);
      syncQueueService.processQueue().catch(() => {});
    }

    let localRows: any[] = [];
    const db = getDatabase();
    if (db) {
      try {
        localRows = db.getAllSync(
          `SELECT * FROM local_workout_sessions WHERE status = 'completed' AND user_id = ? ORDER BY started_at DESC LIMIT ?`,
          [userId, limit]
        );
      } catch (err) {
        console.warn('[WorkoutService] Could not read local sessions:', err);
      }
    }

    if (userId === GUEST_USER_ID) {
      return localRows;
    }

    try {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'completed')
        .order('started_at', { ascending: false })
        .limit(limit);

      if (error || !data) return localRows;

      // Merge and deduplicate by canonical deterministic UUID without losing local volume metrics or local set lookup IDs
      const map = new Map<string, any>();
      localRows.forEach((r) => map.set(toDeterministicUuid(r.id), r));
      data.forEach((r) => {
        const canonicalId = toDeterministicUuid(r.id);
        const existing = map.get(canonicalId);
        const notesVolMatch =
          typeof r.notes === 'string'
            ? r.notes.match(/volume\s+(\d+(?:\.\d+)?)\s*kg/i)
            : null;
        const parsedNotesVol = notesVolMatch
          ? Number(notesVolMatch[1])
          : undefined;
        map.set(canonicalId, {
          ...existing,
          ...r,
          id: existing?.id || r.id,
          total_volume_kg:
            (r as Record<string, any>).total_volume_kg ??
            existing?.total_volume_kg ??
            parsedNotesVol ??
            0,
        });
      });

      return Array.from(map.values()).sort(
        (a, b) =>
          new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
      );
    } catch {
      return localRows;
    }
  },

  /**
   * Check for currently in-progress active workout for the active user scope
   */
  getActiveSession(): LocalWorkoutSessionRow | null {
    return readActiveSessionForUser(currentUserId);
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
   * Get workout routines (isolated per user scope, merged from Supabase workout_plans & local storage)
   */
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
        const remoteTitles = new Set(
          remoteRoutines.map((r) => r.title.trim().toLowerCase())
        );
        for (const item of remoteRoutines) mergedMap.set(item.id, item);

        for (const item of localRoutines) {
          const isUnsyncedLocal =
            item.id.startsWith('routine_') ||
            item.id.startsWith('split_') ||
            !isValidUuid(item.id);
          if (isUnsyncedLocal && !mergedMap.has(item.id)) {
            if (!remoteTitles.has(item.title.trim().toLowerCase())) {
              // Automatically back up unsynced local routine (e.g. recovered "mantap") to Supabase workout_plans
              try {
                const { data: inserted } = await supabase
                  .from('workout_plans')
                  .insert({
                    user_id: userId,
                    name: item.title,
                    description: JSON.stringify({
                      exercises: item.defaultExercises,
                    }),
                    is_archived: false,
                  })
                  .select('*')
                  .maybeSingle();

                if (inserted?.id) {
                  mergedMap.set(inserted.id, {
                    ...item,
                    id: inserted.id,
                  });
                  continue;
                }
              } catch {}
            }
            mergedMap.set(item.id, item);
          }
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

  /**
   * Create and save a new workout routine to scoped local cache & Supabase workout_plans
   */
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
      } catch {
        // keep local id
      }
    }

    const existing = await readLocalCustomSplits(userId);
    const updated = [newRoutine, ...existing];
    await writeLocalCustomSplits(userId, updated);
    return newRoutine;
  },

  /**
   * Update an existing workout routine in scoped local cache & Supabase workout_plans
   */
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
    const updatedList = existing.map((item) =>
      item.id === input.id ? updatedRoutine : item
    );
    await writeLocalCustomSplits(userId, updatedList);

    if (userId !== GUEST_USER_ID && !input.id.startsWith('split_') && !input.id.startsWith('routine_')) {
      try {
        await supabase
          .from('workout_plans')
          .update({
            name: trimmedTitle,
            description: JSON.stringify({
              exercises: input.defaultExercises,
            }),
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

  /**
   * Delete a workout routine
   */
  async deleteCustomSplit(id: string): Promise<void> {
    const userId = await resolveActiveUserId();
    const existing = await readLocalCustomSplits(userId);
    const updated = existing.filter((s) => s.id !== id);
    await writeLocalCustomSplits(userId, updated);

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

  /**
   * Compute per-exercise history stats (Best e1RM, Heaviest, Workouts, Last done)
   * merged from local SQLite and Supabase workout_logs/workout_sets.
   */
  async getExerciseHistoryStats(
    exerciseId: string | undefined,
    exerciseName: string
  ): Promise<ExerciseHistoryStats> {
    const empty: ExerciseHistoryStats = {
      bestE1rmKg: null,
      heaviestKg: null,
      workoutsCount: 0,
      lastDoneLabel: 'Never',
      sessions: [],
    };

    const normalizedName = exerciseName.trim().toLowerCase();
    if (!normalizedName) return empty;

    const userId = await resolveActiveUserId();
    const db = getDatabase();
    const routines = await readLocalCustomSplits(userId);

    const sessionMap = new Map<
      string,
      {
        sessionId: string;
        sessionTitle: string;
        dateIso: string;
        sets: ExerciseHistorySet[];
      }
    >();

    // 1. Read from local SQLite
    if (db) {
      try {
        const localSessions = db.getAllSync<any>(
          `SELECT id, title, started_at, completed_at FROM local_workout_sessions
           WHERE status = 'completed' AND user_id = ?
           ORDER BY COALESCE(completed_at, started_at) DESC`,
          [userId]
        );

        for (const sess of localSessions) {
          const localSets = db.getAllSync<any>(
            `SELECT * FROM local_workout_sets
             WHERE id LIKE ? OR workout_log_id LIKE ?
             ORDER BY set_number ASC`,
            [`${sess.id}%`, `${sess.id}%`]
          );

          const matchingRoutine = routines.find(
            (r) => r.title.trim().toLowerCase() === String(sess.title || '').trim().toLowerCase()
          );
          const primaryFallback =
            matchingRoutine?.defaultExercises?.[0]?.trim().toLowerCase() ||
            (String(sess.title || '')
              .toLowerCase()
              .replace(/\s+session$/, '')
              .trim());

          const matchedSets: ExerciseHistorySet[] = [];
          for (const s of localSets) {
            const parts = String(s.workout_log_id || '').split('_log_');
            const rawKey = (parts[1] || 'primary').trim().toLowerCase();
            const resolvedExName = rawKey === 'primary' ? primaryFallback : rawKey;

            if (resolvedExName !== normalizedName) continue;

            const weightKg = Number(s.weight_kg) || 0;
            const reps = Number(s.reps) || 0;
            const completed = Boolean(s.completed);
            if (!completed && weightKg <= 0 && reps <= 0) continue;

            matchedSets.push({
              setNumber: Number(s.set_number) || matchedSets.length + 1,
              weightKg,
              reps,
              completed,
              e1rm: completed ? calculateEpleyE1rm(weightKg, reps) : 0,
            });
          }

          if (matchedSets.length > 0) {
            const canonicalKey = toDeterministicUuid(String(sess.id));
            sessionMap.set(canonicalKey, {
              sessionId: String(sess.id),
              sessionTitle: sess.title || 'Workout Session',
              dateIso: sess.completed_at || sess.started_at || new Date().toISOString(),
              sets: matchedSets.sort((a, b) => a.setNumber - b.setNumber),
            });
          }
        }
      } catch (err) {
        console.warn('[WorkoutService] Local exercise history read failed:', err);
      }
    }

    // 2. Merge from Supabase workout_logs + workout_sets when authenticated
    if (userId !== GUEST_USER_ID) {
      try {
        const cloudExId = exerciseId || resolveExerciseIdForCloud(exerciseName);
        const { data: logsData } = await supabase
          .from('workout_logs')
          .select(
            `id, session_id, exercise_id, notes,
             workout_sessions!inner(id, user_id, title, status, started_at, completed_at),
             workout_sets(id, set_number, weight_kg, reps, completed)`
          )
          .eq('workout_sessions.user_id', userId)
          .eq('workout_sessions.status', 'completed')
          .or(`exercise_id.eq.${cloudExId},notes.ilike.${exerciseName.trim()}`);

        if (Array.isArray(logsData)) {
          for (const log of logsData as any[]) {
            const sess = log.workout_sessions;
            if (!sess?.id) continue;
            const canonicalKey = toDeterministicUuid(String(sess.id));
            if (sessionMap.has(canonicalKey)) continue;

            const rawSets = Array.isArray(log.workout_sets) ? log.workout_sets : [];
            const mappedSets: ExerciseHistorySet[] = rawSets
              .map((s: any) => {
                const weightKg = Number(s.weight_kg) || 0;
                const reps = Number(s.reps) || 0;
                const completed = Boolean(s.completed);
                return {
                  setNumber: Number(s.set_number) || 1,
                  weightKg,
                  reps,
                  completed,
                  e1rm: completed ? calculateEpleyE1rm(weightKg, reps) : 0,
                };
              })
              .filter((s: ExerciseHistorySet) => s.completed || s.weightKg > 0 || s.reps > 0)
              .sort((a: ExerciseHistorySet, b: ExerciseHistorySet) => a.setNumber - b.setNumber);

            if (mappedSets.length > 0) {
              sessionMap.set(canonicalKey, {
                sessionId: String(sess.id),
                sessionTitle: sess.title || 'Workout Session',
                dateIso: sess.completed_at || sess.started_at || new Date().toISOString(),
                sets: mappedSets,
              });
            }
          }
        }
      } catch {
        // non-fatal offline fallback
      }
    }

    const sessions: ExerciseHistorySession[] = Array.from(sessionMap.values())
      .sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime())
      .map((s) => ({
        sessionId: s.sessionId,
        sessionTitle: s.sessionTitle,
        dateIso: s.dateIso,
        dateLabel: formatShortMonthDateYear(s.dateIso),
        bestE1rm: s.sets.reduce((max, st) => Math.max(max, st.e1rm), 0),
        sets: s.sets,
      }));

    if (sessions.length === 0) return empty;

    let bestE1rmKg: number | null = null;
    let heaviestKg: number | null = null;

    for (const sess of sessions) {
      for (const st of sess.sets) {
        if (!st.completed) continue;
        if (st.weightKg > 0 && (heaviestKg === null || st.weightKg > heaviestKg)) {
          heaviestKg = st.weightKg;
        }
        if (st.e1rm > 0 && (bestE1rmKg === null || st.e1rm > bestE1rmKg)) {
          bestE1rmKg = st.e1rm;
        }
      }
    }

    return {
      bestE1rmKg,
      heaviestKg,
      workoutsCount: sessions.length,
      lastDoneLabel: sessions[0].dateLabel,
      sessions,
    };
  },
};

// Keep workout user scope automatically synchronized with Supabase Auth state
supabase.auth
  .getSession()
  .then(({ data: { session } }) => {
    applyUserScope(session?.user?.id ?? null);
  })
  .catch(() => {});

supabase.auth.onAuthStateChange((_event, session) => {
  const next = applyUserScope(session?.user?.id ?? null);
  notifyActiveSessionChanged(readActiveSessionForUser(next));
});
