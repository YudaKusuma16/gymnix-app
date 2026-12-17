import { aiChatService } from '@/features/assistant/services/aiChatService';
import { supabase } from '@/lib/supabase';
import {
  buildDatabaseContext,
  getCachedAssistantExercises,
  getCachedBaseContext,
} from '@/features/assistant/services/assistantContextService';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
  },
}));

jest.mock('@/features/assistant/services/assistantContextService', () => ({
  buildDatabaseContext: jest.fn(),
  getCachedAssistantExercises: jest.fn(),
  getCachedBaseContext: jest.fn(),
}));

describe('aiChatService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (buildDatabaseContext as jest.Mock).mockResolvedValue('USER PROFILE CONTEXT');
    (getCachedBaseContext as jest.Mock).mockReturnValue('BASE CONTEXT');
    (getCachedAssistantExercises as jest.Mock).mockReturnValue([]);
  });

  it('invokes ai-chat Edge Function and parses reply + Rekomendasi line', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'internal reasoning' },
                { text: '**Push Day** focus:\n1. Bench Press — 3 set x 8 rep\nRekomendasi: Mulai dari 60 kg' },
              ],
            },
          },
        ],
      },
      error: null,
    });

    const reply = await aiChatService.requestReply('Give me a push workout', [
      { id: '1', sender: 'ai', text: 'Halo', timestamp: '09:00' },
      { id: '2', sender: 'user', text: 'Give me a push workout', timestamp: '09:01' },
    ]);

    expect(supabase.functions.invoke).toHaveBeenCalledWith(
      'ai-chat',
      expect.objectContaining({
        body: expect.objectContaining({
          dbContext: 'USER PROFILE CONTEXT',
          temperature: 0.5,
          contents: [{ role: 'user', parts: [{ text: 'Give me a push workout' }] }],
        }),
      })
    );
    expect(reply.text).toContain('Push Day focus:');
    expect(reply.text).not.toContain('**');
    expect(reply.recommendation).toBe('Mulai dari 60 kg');
  });

  it('throws when Edge Function returns an error or empty candidates', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: null,
      error: { message: 'Edge Function failed' },
    });

    await expect(
      aiChatService.requestReply('Hi', [])
    ).rejects.toThrow('Edge Function failed');
  });

  it('merges consecutive same-role turns and includes prior recommendation in history', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        candidates: [{ content: { parts: [{ text: 'Mantap, lanjutkan!' }] } }],
      },
      error: null,
    });

    const reply = await aiChatService.requestReply('Oke siap', [
      { id: '1', sender: 'user', text: 'Halo', timestamp: '09:00' },
      { id: '2', sender: 'user', text: 'Bantu buat program', timestamp: '09:01' },
      {
        id: '3',
        sender: 'ai',
        text: 'Ini programmu',
        recommendation: 'Latihan 3x seminggu',
        timestamp: '09:02',
      },
      { id: '4', sender: 'user', text: 'Oke siap', timestamp: '09:03' },
    ]);

    expect(reply.text).toBe('Mantap, lanjutkan!');
    expect(supabase.functions.invoke).toHaveBeenCalledWith(
      'ai-chat',
      expect.objectContaining({
        body: expect.objectContaining({
          contents: [
            { role: 'user', parts: [{ text: 'Halo\nBantu buat program' }] },
            { role: 'model', parts: [{ text: 'Ini programmu\nRekomendasi: Latihan 3x seminggu' }] },
            { role: 'user', parts: [{ text: 'Oke siap' }] },
          ],
        }),
      })
    );
  });
});
