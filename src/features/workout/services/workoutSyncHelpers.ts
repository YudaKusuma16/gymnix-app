import { exerciseService } from '@/features/exercises/services/exerciseService';
import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { toDeterministicUuid } from '@/utils/uuid';
import type { LocalWorkoutSessionRow } from '@/features/workout/types/workout.types';

export const GUEST_USER_ID = 'guest_local';
export const LEGACY_LOCAL_USER_ID = 'local_athlete';

export function resolveExerciseIdForCloud(exerciseName: string): string {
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

export async function maybeSyncPersonalRecord(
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

export async function syncSessionLogsAndSetsToSupabase(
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

    const { error: logErr } = await supabase
      .from('workout_logs')
      .upsert(Array.from(logMap.values()));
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

export async function backfillUnsyncedSessionsToSupabase(userId: string): Promise<void> {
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

    for (const row of unsyncedRows) {
      try {
        await syncSessionLogsAndSetsToSupabase(db, row.id, userId);
        db.runSync(`UPDATE local_workout_sessions SET sync_status = 'synced' WHERE id = ?`, [
          row.id,
        ]);
      } catch {
        // continue with remaining rows
      }
    }
  } catch (err) {
    console.warn('[WorkoutService] Backfill skipped (offline):', err);
  }
}
