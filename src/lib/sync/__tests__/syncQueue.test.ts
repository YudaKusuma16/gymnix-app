import { syncQueueService } from '@/lib/sync/syncQueue';
import { getDatabase } from '@/lib/sqlite';
import { supabase } from '@/lib/supabase';
import { isValidUuid } from '@/utils/uuid';

jest.mock('@/lib/sqlite', () => ({
  getDatabase: jest.fn(),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
    },
    from: jest.fn(),
  },
}));

describe('syncQueueService (Repository & Offline Outbox Sync)', () => {
  const mockRunSync = jest.fn();
  const mockGetAllSync = jest.fn();
  const mockGetFirstSync = jest.fn();
  const mockUpsert = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (getDatabase as jest.Mock).mockReturnValue({
      runSync: mockRunSync,
      getAllSync: mockGetAllSync,
      getFirstSync: mockGetFirstSync,
    });
    (supabase.from as jest.Mock).mockReturnValue({
      upsert: mockUpsert,
    });
  });

  it('enqueues a pending sync mutation and reads pending count', () => {
    mockGetFirstSync.mockReturnValue({ count: 3 });

    const ok = syncQueueService.enqueue('session', 'ws_123', 'INSERT', {
      id: 'ws_123',
      title: 'Push Day',
    });

    expect(ok).toBe(true);
    expect(mockRunSync).toHaveBeenCalledTimes(1);
    expect(syncQueueService.getPendingCount()).toBe(3);
  });

  it('returns false safely when SQLite native module is unavailable', () => {
    (getDatabase as jest.Mock).mockReturnValue(null);

    expect(
      syncQueueService.enqueue('session', 'ws_123', 'INSERT', { id: 'ws_123' })
    ).toBe(false);
    expect(syncQueueService.getPendingCount()).toBe(0);
  });

  it('skips cloud synchronization when user is in Guest mode', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
    });

    const res = await syncQueueService.processQueue();

    expect(res).toEqual({ synced: 0, failed: 0 });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('syncs session, log, set, and settings entities with normalized UUIDs (happy path)', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: {
          user: { id: '550e8400-e29b-41d4-a716-446655440000' },
        },
      },
    });
    mockGetAllSync.mockReturnValue([
      {
        id: 'sync_guest_skip',
        entity_type: 'session',
        entity_id: 'ws_guest',
        operation: 'INSERT',
        payload: JSON.stringify({ id: 'ws_guest', user_id: 'guest_local' }),
        status: 'pending',
        retry_count: 0,
        created_at: '2026-12-08T00:00:00.000Z',
      },
      {
        id: 'sync_1',
        entity_type: 'session',
        entity_id: 'ws_legacy_99',
        operation: 'INSERT',
        payload: JSON.stringify({
          id: 'ws_legacy_99',
          user_id: 'local_athlete',
          title: 'Latihan 7',
          status: 'completed',
        }),
        status: 'pending',
        retry_count: 0,
        created_at: '2026-12-08T00:00:01.000Z',
      },
      {
        id: 'sync_2',
        entity_type: 'log',
        entity_id: 'ws_legacy_99_log_bench',
        operation: 'INSERT',
        payload: JSON.stringify({
          id: 'ws_legacy_99_log_bench',
          session_id: 'ws_legacy_99',
          exercise_id: '0025',
          order_index: 0,
        }),
        status: 'pending',
        retry_count: 0,
        created_at: '2026-12-08T00:00:02.000Z',
      },
      {
        id: 'sync_3',
        entity_type: 'set',
        entity_id: 'ws_legacy_99_bench_set_1',
        operation: 'INSERT',
        payload: JSON.stringify({
          id: 'ws_legacy_99_bench_set_1',
          workout_log_id: 'ws_legacy_99_log_bench',
          set_number: 1,
          weight_kg: 80,
          reps: 10,
          completed: true,
        }),
        status: 'pending',
        retry_count: 0,
        created_at: '2026-12-08T00:00:03.000Z',
      },
      {
        id: 'sync_4',
        entity_type: 'settings',
        entity_id: 'local_user',
        operation: 'UPDATE',
        payload: JSON.stringify({
          user_id: 'local_user',
          preferred_units: 'metric',
        }),
        status: 'pending',
        retry_count: 0,
        created_at: '2026-12-08T00:00:04.000Z',
      },
    ]);
    mockUpsert.mockResolvedValue({ error: null });

    const res = await syncQueueService.processQueue();

    expect(res).toEqual({ synced: 4, failed: 0 });
    expect(supabase.from).toHaveBeenCalledWith('workout_sessions');
    expect(supabase.from).toHaveBeenCalledWith('workout_logs');
    expect(supabase.from).toHaveBeenCalledWith('workout_sets');
    expect(supabase.from).toHaveBeenCalledWith('user_settings');

    const sessionPayload = mockUpsert.mock.calls[0][0];
    expect(isValidUuid(sessionPayload.id)).toBe(true);
    expect(sessionPayload.user_id).toBe('550e8400-e29b-41d4-a716-446655440000');
  });

  it('marks queue item as failed and records error message on Supabase network error (error path)', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: {
          user: { id: '550e8400-e29b-41d4-a716-446655440000' },
        },
      },
    });
    mockGetAllSync.mockReturnValue([
      {
        id: 'sync_fail_1',
        entity_type: 'session',
        entity_id: 'ws_err_1',
        operation: 'INSERT',
        payload: JSON.stringify({
          id: 'ws_err_1',
          title: 'Leg Day',
          status: 'completed',
        }),
        status: 'pending',
        retry_count: 0,
        created_at: '2026-12-08T00:00:00.000Z',
      },
    ]);
    mockUpsert.mockResolvedValue({ error: new Error('Network Error') });

    const res = await syncQueueService.processQueue();

    expect(res).toEqual({ synced: 0, failed: 1 });
    expect(mockRunSync).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'failed'"),
      ['Network Error', 'sync_fail_1']
    );
  });

  it('syncs profile entities, handles empty queue, and handles SQLite errors safely', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: { user: { id: '550e8400-e29b-41d4-a716-446655440000' } } },
    });

    // Empty queue branch
    mockGetAllSync.mockReturnValue([]);
    await expect(syncQueueService.processQueue()).resolves.toEqual({ synced: 0, failed: 0 });

    // Profile entity branch
    mockGetAllSync.mockReturnValue([
      {
        id: 'sync_prof',
        entity_type: 'profile',
        entity_id: 'u1',
        operation: 'UPDATE',
        payload: JSON.stringify({ id: 'u1', display_name: 'Tester' }),
        status: 'pending',
        retry_count: 0,
        created_at: '2026-12-08T00:00:00.000Z',
      },
    ]);
    mockUpsert.mockResolvedValue({ error: null });
    await expect(syncQueueService.processQueue()).resolves.toEqual({ synced: 1, failed: 0 });
    expect(supabase.from).toHaveBeenCalledWith('profiles');

    // Error fallbacks in enqueue & getPendingCount
    mockRunSync.mockImplementation(() => {
      throw new Error('SQLite busy');
    });
    expect(syncQueueService.enqueue('session', 's1', 'INSERT', {})).toBe(false);
    mockGetFirstSync.mockImplementation(() => {
      throw new Error('SQLite read error');
    });
    expect(syncQueueService.getPendingCount()).toBe(0);
  });
});
