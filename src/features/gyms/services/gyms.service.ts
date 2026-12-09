import { GymItem } from '@/features/gyms/types/gym.types';
import { supabase } from '@/lib/supabase';

/**
 * Fetch nearby gyms via Supabase Edge Function `gyms-nearby` (Geoapify)
 */
export async function fetchNearbyGyms(
  latitude: number,
  longitude: number,
  radiusMeters: number = 25000
): Promise<GymItem[]> {
  try {
    const { data, error } = await supabase.functions.invoke('gyms-nearby', {
      body: {
        latitude,
        longitude,
        radiusMeters,
      },
    });

    if (error) {
      let detail = error.message;
      try {
        const res = (error as { context?: Response }).context;
        if (res && typeof res.json === 'function') {
          const body = await res.json();
          if (body?.error) detail = body.error;
        }
      } catch {
        // fallback to generic error.message
      }
      console.error('[fetchNearbyGyms] Edge Function error:', detail);
      throw new Error(detail);
    }

    return (data?.gyms as GymItem[]) || [];
  } catch (error) {
    console.error('[fetchNearbyGyms] Network error:', error);
    throw error;
  }
}
