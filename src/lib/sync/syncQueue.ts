/**
 * Outbox / Sync Queue Infrastructure for Offline-First Synchronization
 */

import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { generateUuidV4, toDeterministicUuid } from '@/utils/uuid';

export type SyncEntityType = 'session' | 'log' | 'set' | 'profile' | 'settings';
export type SyncOperation = 'INSERT' | 'UPDATE' | 'DELETE';

export interface SyncQueueItem {
  id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  operation: SyncOperation;
  payload: string;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  retry_count: number;
  last_error?: string | null;
  created_at: string;
}

const MAX_RETRIES = 5;
const BATCH_LIMIT = 20;
const SYNCED_RETENTION_DAYS = 7;

async function pushItemToSupabase(item: SyncQueueItem, authUserId: string): Promise<boolean> {
  const parsedPayload = JSON.parse(item.payload);

  // Skip guest-only entities so they never leak into an authenticated user's cloud DB
  if (parsedPayload?.user_id === 'guest_local') {
    return true;
  }

  switch (item.entity_type) {
    case 'session': {
      const payload = {
        ...parsedPayload,
        id: toDeterministicUuid(parsedPayload.id || item.entity_id),
        user_id:
          !parsedPayload.user_id || parsedPayload.user_id === 'local_athlete'
            ? authUserId
            : parsedPayload.user_id,
        started_at:
          parsedPayload.started_at || parsedPayload.completed_at || new Date().toISOString(),
      };
      const { error } = await supabase.from('workout_sessions').upsert(payload);
      if (error) throw error;
      return true;
    }
    case 'log': {
      const payload = {
        ...parsedPayload,
        id: toDeterministicUuid(parsedPayload.id || item.entity_id),
        session_id: toDeterministicUuid(parsedPayload.session_id),
      };
      const { error } = await supabase.from('workout_logs').upsert(payload);
      if (error) throw error;
      return true;
    }
    case 'set': {
      const payload = {
        ...parsedPayload,
        id: toDeterministicUuid(parsedPayload.id || item.entity_id),
        workout_log_id: toDeterministicUuid(parsedPayload.workout_log_id),
      };
      const { error } = await supabase.from('workout_sets').upsert(payload);
      if (error) throw error;
      return true;
    }
    case 'profile': {
      const { error } = await supabase.from('profiles').upsert(parsedPayload);
      if (error) throw error;
      return true;
    }
    case 'settings': {
      const payload = {
        ...parsedPayload,
        user_id:
          !parsedPayload.user_id || parsedPayload.user_id === 'local_user'
            ? authUserId
            : parsedPayload.user_id,
      };
      const { error } = await supabase.from('user_settings').upsert(payload);
      if (error) throw error;
      return true;
    }
  }
}

export const syncQueueService = {
  /**
   * Enqueue a sync task into the SQLite outbox.
   */
  enqueue(
    entityType: SyncEntityType,
    entityId: string,
    operation: SyncOperation,
    payload: Record<string, any>
  ): boolean {
    const db = getDatabase();
    if (!db) return false;

    const id = generateUuidV4();
    const now = new Date().toISOString();

    try {
      db.runSync(
        `INSERT INTO sync_queue (id, entity_type, entity_id, operation, payload, status, retry_count, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', 0, ?)`,
        [id, entityType, entityId, operation, JSON.stringify(payload), now]
      );
      return true;
    } catch (err) {
      console.error('[SyncQueue] Error enqueueing operation:', err);
      return false;
    }
  },

  /**
   * Process pending/failed items in sync_queue and send to Supabase.
   */
  async processQueue(): Promise<{ synced: number; failed: number }> {
    const db = getDatabase();
    if (!db) return { synced: 0, failed: 0 };

    const {
      data: { session },
    } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
    const authUserId = session?.user?.id;
    if (!authUserId) return { synced: 0, failed: 0 };

    let synced = 0;
    let failed = 0;

    try {
      const items = db.getAllSync<SyncQueueItem>(
        `SELECT * FROM sync_queue WHERE status IN ('pending', 'failed') AND retry_count < ? ORDER BY created_at ASC LIMIT ?`,
        [MAX_RETRIES, BATCH_LIMIT]
      );
      if (items.length === 0) return { synced: 0, failed: 0 };

      for (const item of items) {
        db.runSync(`UPDATE sync_queue SET status = 'syncing' WHERE id = ?`, [item.id]);

        try {
          const parsed = JSON.parse(item.payload);
          if (parsed?.user_id === 'guest_local') {
            db.runSync(`UPDATE sync_queue SET status = 'synced' WHERE id = ?`, [item.id]);
            continue;
          }

          await pushItemToSupabase(item, authUserId);

          db.runSync(
            `UPDATE sync_queue SET status = 'synced', retry_count = retry_count + 1 WHERE id = ?`,
            [item.id]
          );

          if (item.entity_type === 'session') {
            db.runSync(`UPDATE local_workout_sessions SET sync_status = 'synced' WHERE id = ?`, [
              item.entity_id,
            ]);
          } else if (item.entity_type === 'set') {
            db.runSync(`UPDATE local_workout_sets SET sync_status = 'synced' WHERE id = ?`, [
              item.entity_id,
            ]);
          }
          synced++;
        } catch (itemErr: any) {
          failed++;
          db.runSync(
            `UPDATE sync_queue SET status = 'failed', retry_count = retry_count + 1, last_error = ? WHERE id = ?`,
            [itemErr?.message || String(itemErr), item.id]
          );
        }
      }

      this.purgeOldSynced(SYNCED_RETENTION_DAYS);
    } catch (err) {
      console.warn('[SyncQueue] Processing failed (likely offline):', err);
    }

    return { synced, failed };
  },

  /**
   * Remove synced outbox entries older than `daysOld` to keep the table bounded.
   */
  purgeOldSynced(daysOld: number = SYNCED_RETENTION_DAYS): void {
    const db = getDatabase();
    if (!db) return;
    try {
      const cutoff = new Date(Date.now() - daysOld * 86_400_000).toISOString();
      db.runSync(`DELETE FROM sync_queue WHERE status = 'synced' AND created_at < ?`, [cutoff]);
    } catch {
      // ignore cleanup error
    }
  },

  /**
   * Get total pending operations count.
   */
  getPendingCount(): number {
    const db = getDatabase();
    if (!db) return 0;
    try {
      const res = db.getFirstSync<{ count: number }>(
        `SELECT COUNT(*) as count FROM sync_queue WHERE status = 'pending'`
      );
      return res?.count || 0;
    } catch {
      return 0;
    }
  },
};
