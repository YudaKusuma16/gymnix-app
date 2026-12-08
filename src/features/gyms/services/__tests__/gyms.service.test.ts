import { fetchNearbyGyms } from '@/features/gyms/services/gyms.service';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
  },
}));

describe('gyms.service (gyms-nearby Edge Function client)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns gyms from gyms-nearby Edge Function', async () => {
    const mockGyms = [{ id: 'g1', name: 'Fit Hub', distance: '1.2 km away' }];
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { gyms: mockGyms },
      error: null,
    });

    const result = await fetchNearbyGyms(-6.2, 106.8, 5000);
    expect(supabase.functions.invoke).toHaveBeenCalledWith('gyms-nearby', {
      body: { latitude: -6.2, longitude: 106.8, radiusMeters: 5000 },
    });
    expect(result).toEqual(mockGyms);
  });

  it('extracts detailed error message from Edge Function response context', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: {
          json: async () => ({ error: 'Geoapify Places error: 401' }),
        },
      },
    });

    await expect(fetchNearbyGyms(-6.2, 106.8)).rejects.toThrow('Geoapify Places error: 401');
  });

  it('returns empty array when data.gyms is missing and falls back to generic error if context.json fails', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {},
      error: null,
    });
    await expect(fetchNearbyGyms(-6.2, 106.8)).resolves.toEqual([]);

    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: null,
      error: {
        message: 'Generic Edge Error',
        context: {
          json: async () => {
            throw new Error('Invalid JSON');
          },
        },
      },
    });
    await expect(fetchNearbyGyms(-6.2, 106.8)).rejects.toThrow('Generic Edge Error');
  });
});
