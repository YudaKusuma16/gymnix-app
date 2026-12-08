import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { syncQueueService } from '@/lib/sync/syncQueue';
import { toDeterministicUuid } from '@/utils/uuid';
import { readLocalCustomSplits } from '@/features/workout/services/routineService';
import {
  backfillUnsyncedSessionsToSupabase,
  GUEST_USER_ID,
  resolveExerciseIdForCloud,
} from '@/features/workout/services/workoutSyncHelpers';
import type {
  ExerciseHistorySession,
  ExerciseHistorySet,
  ExerciseHistoryStats,
} from '@/features/workout/types/workout.types';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function calculateEpleyE1rm(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30));
}

function formatShortMonthDateYear(input?: string): string {
  if (!input) return 'Never';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return 'Never';
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function createWorkoutHistoryService(
  resolveActiveUserId: () => Promise<string>,
  claimLegacyLocalSessions: (userId: string) => void
) {
  return {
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

    async getWorkoutHistory(limit: number = 20) {
      const userId = await resolveActiveUserId();

      if (userId !== GUEST_USER_ID) {
        claimLegacyLocalSessions(userId);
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

        const map = new Map<string, any>();
        localRows.forEach((r) => map.set(toDeterministicUuid(r.id), r));
        data.forEach((r) => {
          const canonicalId = toDeterministicUuid(r.id);
          const existing = map.get(canonicalId);
          const notesVolMatch =
            typeof r.notes === 'string'
              ? r.notes.match(/volume\s+(\d+(?:\.\d+)?)\s*kg/i)
              : null;
          const parsedNotesVol = notesVolMatch ? Number(notesVolMatch[1]) : undefined;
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
          (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
        );
      } catch {
        return localRows;
      }
    },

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
              String(sess.title || '')
                .toLowerCase()
                .replace(/\s+session$/, '')
                .trim();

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
}
