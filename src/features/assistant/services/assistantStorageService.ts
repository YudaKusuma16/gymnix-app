import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { toDeterministicUuid } from '@/utils/uuid';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface SavedMealPlan {
  id: string;
  title: string;
  subtitle: string;
  items: string[];
  createdAt: string;
}

export interface StoredChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  recommendation?: string;
  suggestedRoutine?: {
    title: string;
    subtitle: string;
    tag: string;
    estMinutes: string;
    exercises: string[];
  };
  suggestedMealPlan?: {
    title: string;
    subtitle: string;
    items: string[];
  };
  savedRoutine?: boolean;
  savedMeal?: boolean;
  timestamp: string;
  isError?: boolean;
}

export interface AiChatSession {
  id: string;
  title: string;
  lastMessage: string;
  updatedAt: string;
  messages: StoredChatMessage[];
}

const GUEST_USER_ID = '00000000-0000-0000-0000-000000000000';

async function resolveScopeUserId(): Promise<string> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.user?.id) return session.user.id;
  } catch {}
  return GUEST_USER_ID;
}

function sanitizeKey(raw: string): string {
  return (raw || GUEST_USER_ID).replace(/[^A-Za-z0-9._-]/g, '_');
}

async function readFallbackJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? localStorage.getItem(key)
        : await SecureStore.getItemAsync(key);
    if (raw) {
      return JSON.parse(raw) as T;
    }
  } catch {}
  return fallback;
}

async function writeFallbackJson<T>(key: string, value: T): Promise<void> {
  try {
    const raw = JSON.stringify(value);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem(key, raw);
    } else {
      await SecureStore.setItemAsync(key, raw);
    }
  } catch {}
}

export const assistantStorageService = {
  /**
   * Fetch all saved meal plans (SQLite / fallback + Supabase sync)
   */
  async getSavedMealPlans(): Promise<SavedMealPlan[]> {
    const userId = await resolveScopeUserId();
    const db = getDatabase();
    let localPlans: SavedMealPlan[] = [];

    if (db) {
      try {
        const rows = db.getAllSync<any>(
          `SELECT * FROM local_saved_meal_plans WHERE user_id = ? ORDER BY created_at DESC`,
          [userId]
        );
        localPlans = rows.map((r) => ({
          id: String(r.id),
          title: String(r.title || 'Saved Meal Plan'),
          subtitle: String(r.subtitle || ''),
          items: (() => {
            try {
              const parsed = JSON.parse(r.items_json || '[]');
              return Array.isArray(parsed) ? parsed : [];
            } catch {
              return [];
            }
          })(),
          createdAt: String(r.created_at || new Date().toISOString()),
        }));
      } catch {}
    } else {
      localPlans = await readFallbackJson<SavedMealPlan[]>(
        `gymnix_meal_plans_${sanitizeKey(userId)}`,
        []
      );
    }

    if (userId === GUEST_USER_ID) {
      return localPlans;
    }

    try {
      const { data, error } = await supabase
        .from('workout_plans')
        .select('*')
        .eq('user_id', userId)
        .eq('is_archived', false)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const remotePlans: SavedMealPlan[] = [];
        for (const row of data as any[]) {
          if (!row.description) continue;
          try {
            const meta = JSON.parse(row.description);
            if (meta?.type === 'meal_plan' && Array.isArray(meta.items)) {
              remotePlans.push({
                id: String(row.id),
                title: String(row.name || 'Saved Meal Plan'),
                subtitle: String(meta.subtitle || `${meta.items.length} meal items`),
                items: meta.items,
                createdAt: String(row.created_at || new Date().toISOString()),
              });
            }
          } catch {}
        }

        const mergedMap = new Map<string, SavedMealPlan>();
        for (const r of remotePlans) mergedMap.set(r.id, r);
        for (const l of localPlans) {
          if (!mergedMap.has(l.id) && l.id.startsWith('meal_')) {
            mergedMap.set(l.id, l);
          }
        }
        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        if (db) {
          for (const plan of merged) {
            db.runSync(
              `INSERT OR REPLACE INTO local_saved_meal_plans (id, user_id, title, subtitle, items_json, created_at, updated_at, sync_status)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'synced')`,
              [
                plan.id,
                userId,
                plan.title,
                plan.subtitle,
                JSON.stringify(plan.items),
                plan.createdAt,
                plan.createdAt,
              ]
            );
          }
        } else {
          await writeFallbackJson(
            `gymnix_meal_plans_${sanitizeKey(userId)}`,
            merged
          );
        }

        return merged;
      }
    } catch {}

    return localPlans;
  },

  /**
   * Save a meal plan to SQLite / local cache & Supabase workout_plans
   */
  async saveMealPlan(input: {
    title: string;
    subtitle: string;
    items: string[];
  }): Promise<SavedMealPlan> {
    const userId = await resolveScopeUserId();
    const now = new Date().toISOString();
    const plan: SavedMealPlan = {
      id: `meal_${Date.now()}`,
      title: input.title.trim() || 'AI Meal Plan',
      subtitle: input.subtitle || `${input.items.length} meal items`,
      items: input.items,
      createdAt: now,
    };

    if (userId !== GUEST_USER_ID) {
      try {
        const { data } = await supabase
          .from('workout_plans')
          .insert({
            user_id: userId,
            name: plan.title,
            description: JSON.stringify({
              type: 'meal_plan',
              subtitle: plan.subtitle,
              items: plan.items,
            }),
            is_archived: false,
          })
          .select('id, created_at')
          .maybeSingle();

        if (data?.id) {
          plan.id = String(data.id);
          if (data.created_at) plan.createdAt = String(data.created_at);
        }
      } catch {}
    }

    const db = getDatabase();
    if (db) {
      try {
        db.runSync(
          `INSERT OR REPLACE INTO local_saved_meal_plans (id, user_id, title, subtitle, items_json, created_at, updated_at, sync_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            plan.id,
            userId,
            plan.title,
            plan.subtitle,
            JSON.stringify(plan.items),
            plan.createdAt,
            now,
            plan.id.startsWith('meal_') ? 'pending' : 'synced',
          ]
        );
      } catch {}
    } else {
      const existing = await readFallbackJson<SavedMealPlan[]>(
        `gymnix_meal_plans_${sanitizeKey(userId)}`,
        []
      );
      await writeFallbackJson(
        `gymnix_meal_plans_${sanitizeKey(userId)}`,
        [plan, ...existing.filter((p) => p.id !== plan.id)]
      );
    }

    return plan;
  },

  /**
   * Rename a saved meal plan in SQLite / local cache & Supabase
   */
  async updateMealPlanTitle(id: string, title: string): Promise<string> {
    const trimmed = title.trim();
    if (!trimmed) return title;

    const userId = await resolveScopeUserId();
    const now = new Date().toISOString();
    const db = getDatabase();

    if (db) {
      try {
        db.runSync(
          `UPDATE local_saved_meal_plans SET title = ?, updated_at = ?, sync_status = ? WHERE id = ?`,
          [
            trimmed,
            now,
            id.startsWith('meal_') || userId === GUEST_USER_ID ? 'pending' : 'synced',
            id,
          ]
        );
      } catch {}
    } else {
      const existing = await readFallbackJson<SavedMealPlan[]>(
        `gymnix_meal_plans_${sanitizeKey(userId)}`,
        []
      );
      await writeFallbackJson(
        `gymnix_meal_plans_${sanitizeKey(userId)}`,
        existing.map((p) => (p.id === id ? { ...p, title: trimmed } : p))
      );
    }

    if (userId !== GUEST_USER_ID && !id.startsWith('meal_')) {
      try {
        await supabase
          .from('workout_plans')
          .update({ name: trimmed })
          .eq('id', id)
          .eq('user_id', userId);
      } catch {}
    }

    return trimmed;
  },

  /**
   * Delete a saved meal plan from SQLite / local cache & Supabase
   */
  async deleteMealPlan(id: string): Promise<void> {
    const userId = await resolveScopeUserId();
    const db = getDatabase();

    if (db) {
      try {
        db.runSync(`DELETE FROM local_saved_meal_plans WHERE id = ?`, [id]);
      } catch {}
    } else {
      const existing = await readFallbackJson<SavedMealPlan[]>(
        `gymnix_meal_plans_${sanitizeKey(userId)}`,
        []
      );
      await writeFallbackJson(
        `gymnix_meal_plans_${sanitizeKey(userId)}`,
        existing.filter((p) => p.id !== id)
      );
    }

    if (userId !== GUEST_USER_ID && !id.startsWith('meal_')) {
      try {
        await supabase
          .from('workout_plans')
          .update({ is_archived: true })
          .eq('id', id)
          .eq('user_id', userId);
      } catch {}
    }
  },

  /**
   * Fetch all AI chat sessions (SQLite / local cache + Supabase sync)
   */
  async getChatSessions(): Promise<AiChatSession[]> {
    const userId = await resolveScopeUserId();
    const db = getDatabase();
    let localSessions: AiChatSession[] = [];

    if (db) {
      try {
        const rows = db.getAllSync<any>(
          `SELECT * FROM local_ai_chat_sessions WHERE user_id = ? ORDER BY updated_at DESC`,
          [userId]
        );
        localSessions = rows.map((r) => {
          const msgRows = db.getAllSync<any>(
            `SELECT * FROM local_ai_chat_messages WHERE chat_id = ? ORDER BY created_at ASC`,
            [r.id]
          );
          const messages: StoredChatMessage[] = msgRows.map((m) => ({
            id: String(m.id),
            sender: m.sender === 'user' ? 'user' : 'ai',
            text: String(m.text || ''),
            recommendation: m.recommendation || undefined,
            suggestedRoutine: m.suggested_routine
              ? JSON.parse(m.suggested_routine)
              : undefined,
            suggestedMealPlan: m.suggested_meal_plan
              ? JSON.parse(m.suggested_meal_plan)
              : undefined,
            savedRoutine: Boolean(m.saved_routine),
            savedMeal: Boolean(m.saved_meal),
            timestamp: String(m.timestamp_label || ''),
          }));
          return {
            id: String(r.id),
            title: String(r.title || 'New Chat'),
            lastMessage: String(r.last_message || ''),
            updatedAt: String(r.updated_at || new Date().toISOString()),
            messages,
          };
        });
      } catch {}
    } else {
      localSessions = await readFallbackJson<AiChatSession[]>(
        `gymnix_ai_chats_${sanitizeKey(userId)}`,
        []
      );
    }

    if (userId === GUEST_USER_ID) {
      return localSessions;
    }

    try {
      const { data, error } = await supabase
        .from('workout_plans')
        .select('*')
        .eq('user_id', userId)
        .eq('is_archived', false)
        .order('updated_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const remoteSessions: AiChatSession[] = [];
        for (const row of data as any[]) {
          if (!row.description) continue;
          try {
            const meta = JSON.parse(row.description);
            if (meta?.type === 'ai_chat' && Array.isArray(meta.messages)) {
              remoteSessions.push({
                id: String(meta.localChatId || row.id),
                title: String(row.name || 'Chat'),
                lastMessage: String(meta.lastMessage || ''),
                updatedAt: String(meta.updatedAt || row.updated_at || row.created_at),
                messages: meta.messages,
              });
            }
          } catch {}
        }

        const mergedMap = new Map<string, AiChatSession>();
        for (const r of remoteSessions) mergedMap.set(r.id, r);
        for (const l of localSessions) {
          const existing = mergedMap.get(l.id);
          if (
            !existing ||
            new Date(l.updatedAt).getTime() >= new Date(existing.updatedAt).getTime()
          ) {
            mergedMap.set(l.id, l);
          }
        }

        return Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      }
    } catch {}

    return localSessions;
  },

  /**
   * Persist/update a chat session & its messages locally and in Supabase
   */
  async saveChatSession(session: AiChatSession): Promise<void> {
    const userId = await resolveScopeUserId();
    const now = session.updatedAt || new Date().toISOString();
    const db = getDatabase();

    if (db) {
      try {
        db.runSync(
          `INSERT OR REPLACE INTO local_ai_chat_sessions (id, user_id, title, last_message, created_at, updated_at, sync_status)
           VALUES (?, ?, ?, ?, COALESCE((SELECT created_at FROM local_ai_chat_sessions WHERE id = ?), ?), ?, 'pending')`,
          [
            session.id,
            userId,
            session.title,
            session.lastMessage,
            session.id,
            now,
            now,
          ]
        );

        db.runSync(`DELETE FROM local_ai_chat_messages WHERE chat_id = ?`, [
          session.id,
        ]);

        session.messages.forEach((m, idx) => {
          const createdOrder = new Date(Date.now() + idx).toISOString();
          const rowId = m.id.startsWith(`${session.id}_msg_`)
            ? m.id
            : `${session.id}_msg_${m.id}`;
          db.runSync(
            `INSERT OR REPLACE INTO local_ai_chat_messages (id, chat_id, sender, text, recommendation, suggested_routine, suggested_meal_plan, saved_routine, saved_meal, timestamp_label, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              rowId,
              session.id,
              m.sender,
              m.text,
              m.recommendation ?? null,
              m.suggestedRoutine ? JSON.stringify(m.suggestedRoutine) : null,
              m.suggestedMealPlan ? JSON.stringify(m.suggestedMealPlan) : null,
              m.savedRoutine ? 1 : 0,
              m.savedMeal ? 1 : 0,
              m.timestamp,
              createdOrder,
            ]
          );
        });
      } catch {}
    } else {
      const existing = await readFallbackJson<AiChatSession[]>(
        `gymnix_ai_chats_${sanitizeKey(userId)}`,
        []
      );
      const updated = [session, ...existing.filter((c) => c.id !== session.id)].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      await writeFallbackJson(`gymnix_ai_chats_${sanitizeKey(userId)}`, updated);
    }

    if (userId !== GUEST_USER_ID) {
      try {
        const cloudId = toDeterministicUuid(`ai_chat_${userId}_${session.id}`);
        await supabase.from('workout_plans').upsert({
          id: cloudId,
          user_id: userId,
          name: session.title,
          description: JSON.stringify({
            type: 'ai_chat',
            localChatId: session.id,
            lastMessage: session.lastMessage,
            updatedAt: now,
            messages: session.messages,
          }),
          is_archived: false,
          updated_at: now,
        });
      } catch {}
    }
  },

  /**
   * Delete a chat session locally and in Supabase
   */
  async deleteChatSession(chatId: string): Promise<void> {
    const userId = await resolveScopeUserId();
    const db = getDatabase();

    if (db) {
      try {
        db.runSync(`DELETE FROM local_ai_chat_messages WHERE chat_id = ?`, [chatId]);
        db.runSync(`DELETE FROM local_ai_chat_sessions WHERE id = ?`, [chatId]);
      } catch {}
    } else {
      const existing = await readFallbackJson<AiChatSession[]>(
        `gymnix_ai_chats_${sanitizeKey(userId)}`,
        []
      );
      await writeFallbackJson(
        `gymnix_ai_chats_${sanitizeKey(userId)}`,
        existing.filter((c) => c.id !== chatId)
      );
    }

    if (userId !== GUEST_USER_ID) {
      try {
        const cloudId = toDeterministicUuid(`ai_chat_${userId}_${chatId}`);
        await supabase
          .from('workout_plans')
          .update({ is_archived: true })
          .eq('id', cloudId)
          .eq('user_id', userId);
      } catch {}
    }
  },
};
