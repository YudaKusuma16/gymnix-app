import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { syncQueueService } from '@/lib/sync/syncQueue';
import { generateUuidV4, toDeterministicUuid } from '@/utils/uuid';
import {
  GUEST_USER_ID,
  LEGACY_LOCAL_USER_ID,
  maybeSyncPersonalRecord,
  resolveExerciseIdForCloud,
  syncSessionLogsAndSetsToSupabase,
} from '@/features/workout/services/workoutSyncHelpers';
import type {
  LocalWorkoutSessionRow,
  WorkoutSessionSummary,
} from '@/features/workout/types/workout.types';

let currentUserId: string = GUEST_USER_ID;
const enqueuedCloudLogs = new Set<string>();

let activeSessionInMemory: LocalWorkoutSessionRow | null = null;
let activeSessionPaused = false;
let activeSessionAccumulatedSec = 0;
let activeSessionLastResumedMs = 0;
let activeSessionExercises: string[] = [];

export type ActiveSessionListener = (session: LocalWorkoutSessionRow | null) => void;
const activeSessionListeners = new Set<ActiveSessionListener>();

function notifyActiveSessionChanged(session: LocalWorkoutSessionRow | null) {
  activeSessionListeners.forEach((listener) => listener(session));
}

function resetInMemoryTimer() {
  activeSessionPaused = false;
  activeSessionAccumulatedSec = 0;
  activeSessionLastResumedMs = 0;
  activeSessionExercises = [];
}

export function claimLegacyLocalSessionsForUser(userId: string): void {
  if (!userId || userId === GUEST_USER_ID) return;
  const db = getDatabase();
  if (!db) return;
  try {
    db.runSync(
      `UPDATE local_workout_sessions SET user_id = ?, sync_status = CASE WHEN sync_status = 'synced' THEN 'synced' ELSE 'pending' END WHERE user_id = ?`,
      [userId, LEGACY_LOCAL_USER_ID]
    );
  } catch {
    // ignore migration error
  }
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
    resetInMemoryTimer();
  }

  if (changed) {
    notifyActiveSessionChanged(readActiveSessionForUser(nextUserId));
  }
  return nextUserId;
}

export async function resolveActiveUserId(): Promise<string> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return applyUserScope(session?.user?.id ?? null);
  } catch {
    return currentUserId || GUEST_USER_ID;
  }
}

export const activeSessionService = {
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

  getActiveSession(): LocalWorkoutSessionRow | null {
    return readActiveSessionForUser(currentUserId);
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
          activeSessionAccumulatedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
        }
      }
      activeSessionLastResumedMs = Date.now();
    }

    if (activeSessionPaused) {
      return activeSessionAccumulatedSec;
    }

    const delta = Math.max(0, Math.floor((Date.now() - activeSessionLastResumedMs) / 1000));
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
            db.runSync(`UPDATE local_workout_sessions SET duration_seconds = ? WHERE id = ?`, [
              activeSessionAccumulatedSec,
              active.id,
            ]);
          } catch {
            // ignore sqlite error
          }
        }
      }
    } else if (!paused && activeSessionPaused) {
      activeSessionLastResumedMs = Date.now();
      activeSessionPaused = false;
    }
    notifyActiveSessionChanged(active ? { ...active } : null);
  },

  async startSession(title: string = 'Full Body Workout', exercises?: string[]): Promise<string> {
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
        db.runSync(
          `UPDATE local_workout_sessions SET status = 'cancelled' WHERE status = 'in_progress' AND user_id = ?`,
          [userId]
        );
        db.runSync(
          `INSERT INTO local_workout_sessions (id, user_id, title, started_at, status, sync_status, updated_at)
           VALUES (?, ?, ?, ?, 'in_progress', 'pending', ?)`,
          [sessionId, userId, title, now, now]
        );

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

  async cancelSession(sessionId?: string): Promise<boolean> {
    const userId = await resolveActiveUserId();
    activeSessionInMemory = null;
    resetInMemoryTimer();
    const db = getDatabase();
    if (db) {
      try {
        db.runSync(
          `UPDATE local_workout_sessions SET status = 'cancelled' WHERE (status = 'in_progress' AND user_id = ?) OR id = ?`,
          [userId, sessionId || '']
        );
        if (sessionId) {
          db.runSync(`DELETE FROM local_workout_sets WHERE workout_log_id LIKE ?`, [
            `${sessionId}%`,
          ]);
        }
      } catch (err) {
        console.error('[WorkoutService] Error cancelling session:', err);
      }
    }
    notifyActiveSessionChanged(null);
    return true;
  },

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
          [params.logId, derivedSessionId, derivedExerciseName, derivedExerciseName, now]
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

  async logSession(summary: WorkoutSessionSummary): Promise<boolean> {
    const sessionId = summary.id || generateUuidV4();
    const now = summary.finishedAt || new Date().toISOString();
    const userId = await resolveActiveUserId();
    const db = getDatabase();

    let startedAt = new Date(Date.now() - (summary.durationSeconds || 0) * 1000).toISOString();
    if (db) {
      try {
        const existingRow = db.getFirstSync<{ started_at: string }>(
          `SELECT started_at FROM local_workout_sessions WHERE id = ?`,
          [sessionId]
        );
        if (existingRow?.started_at) {
          startedAt = existingRow.started_at;
        }
      } catch {
        // ignore sqlite read error
      }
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
    resetInMemoryTimer();
    notifyActiveSessionChanged(null);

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

    if (userId !== GUEST_USER_ID) {
      try {
        const { error } = await supabase.from('workout_sessions').upsert(payload);
        if (!error && db) {
          await syncSessionLogsAndSetsToSupabase(db, sessionId, userId);
          db.runSync(`UPDATE local_workout_sessions SET sync_status = 'synced' WHERE id = ?`, [
            sessionId,
          ]);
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
