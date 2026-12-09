import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Location from 'expo-location';
import * as Haptics from '@/utils/haptics';
import { GymItem } from '../types/gym.types';
import { fetchNearbyGyms } from '../services/gyms.service';

const DEFAULT_RADIUS_METERS = 25000;
const GPS_TIMEOUT_MS = 6000;

export const GYM_FILTER_CHIPS = [
  'All',
  'Nearest (< 3 km)',
  '24/7 Access',
  'Fitness Center',
];

export function useGymList() {
  const [gyms, setGyms] = useState<GymItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [locationName, setLocationName] = useState<string>('Locating...');
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Helper to resolve live GPS coordinates without hardcoded city fallbacks
  const resolveCoordinates = async (): Promise<{
    lat: number | null;
    lng: number | null;
    name: string;
    denied?: boolean;
  }> => {
    let lat: number | null = null;
    let lng: number | null = null;
    let name = 'Current Location';

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status === 'granted') {
        setPermissionDenied(false);

        // Always request fresh GPS coordinates first so mock/updated locations take effect immediately
        const current = await Promise.race([
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), GPS_TIMEOUT_MS)),
        ]).catch(() => null);

        if (current) {
          lat = current.coords.latitude;
          lng = current.coords.longitude;
        } else {
          const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null);
          if (lastKnown) {
            lat = lastKnown.coords.latitude;
            lng = lastKnown.coords.longitude;
          }
        }

        if (lat !== null && lng !== null) {
          try {
            const geocoded = await Location.reverseGeocodeAsync({
              latitude: lat,
              longitude: lng,
            });
            if (geocoded && geocoded.length > 0) {
              const first = geocoded[0];
              name = first.city || first.subregion || first.region || 'Current Location';
            }
          } catch {
            name = 'Current Location';
          }
        } else {
          name = 'Location Unavailable';
        }
      } else {
        setPermissionDenied(true);
        return { lat: null, lng: null, name: 'Location Off', denied: true };
      }
    } catch (locErr) {
      console.warn('[useGymList] GPS reading failed:', locErr);
      return { lat: null, lng: null, name: 'Location Unavailable' };
    }

    return { lat, lng, name };
  };

  const fetchLiveGyms = useCallback(async () => {
    try {
      setErrorMessage(null);
      const { lat, lng, name, denied } = await resolveCoordinates();
      setLocationName(name);

      if (lat === null || lng === null) {
        setGyms([]);
        setErrorMessage(
          denied
            ? 'Location permission is required to find gyms near you.'
            : 'Unable to determine your GPS location. Please enable GPS and try again.'
        );
        return;
      }

      const liveGyms = await fetchNearbyGyms(lat, lng, DEFAULT_RADIUS_METERS);
      setGyms(liveGyms);
      if (name === 'Current Location' && liveGyms[0]?.locality) {
        setLocationName(liveGyms[0].locality);
      }
    } catch (error) {
      console.error('[useGymList] Error loading gyms:', error);
      setGyms([]);
      setErrorMessage(error instanceof Error ? error.message : 'Failed to load nearby gyms.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    const init = async () => {
      try {
        setErrorMessage(null);
        const { lat, lng, name, denied } = await resolveCoordinates();

        if (lat === null || lng === null) {
          if (!ignore) {
            setLocationName(name);
            setGyms([]);
            setErrorMessage(
              denied
                ? 'Location permission is required to find gyms near you.'
                : 'Unable to determine your GPS location. Please enable GPS and try again.'
            );
          }
          return;
        }

        const liveGyms = await fetchNearbyGyms(lat, lng, DEFAULT_RADIUS_METERS);

        if (!ignore) {
          setLocationName(
            name === 'Current Location' && liveGyms[0]?.locality ? liveGyms[0].locality : name
          );
          setGyms(liveGyms);
        }
      } catch (err) {
        console.error('[useGymList] Init error:', err);
        if (!ignore) {
          setGyms([]);
          setErrorMessage(err instanceof Error ? err.message : 'Failed to load nearby gyms.');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };

    init();

    return () => {
      ignore = true;
    };
  }, []);

  const onRefresh = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRefreshing(true);
    fetchLiveGyms();
  }, [fetchLiveGyms]);

  const selectFilter = (chip: string) => {
    Haptics.selectionAsync();
    setSelectedFilter(chip);
  };

  const filteredGyms = useMemo(() => {
    let list = [...gyms];

    if (searchQuery.trim().length > 0) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.address.toLowerCase().includes(q) ||
          g.formattedAddress.toLowerCase().includes(q) ||
          g.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    if (selectedFilter !== 'All') {
      if (selectedFilter === '24/7 Access') {
        list = list.filter((g) => g.badge === '24/7' || g.openHours?.includes('24'));
      } else if (selectedFilter === 'Nearest (< 3 km)') {
        list = list.filter((g) => {
          if (g.distanceMeters !== undefined) {
            return g.distanceMeters <= 3000;
          }
          const num = parseFloat(g.distance);
          return !isNaN(num) && num < 3.0;
        });
      } else if (selectedFilter === 'Fitness Center') {
        list = list.filter((g) =>
          g.tags.some((t) => t.toLowerCase() === 'fitness center')
        );
      }
    }

    return list;
  }, [gyms, searchQuery, selectedFilter]);

  return {
    gyms,
    filteredGyms,
    loading,
    refreshing,
    onRefresh,
    selectedFilter,
    selectFilter,
    searchQuery,
    setSearchQuery,
    filterChips: GYM_FILTER_CHIPS,
    locationName,
    permissionDenied,
    errorMessage,
    refreshGyms: fetchLiveGyms,
  };
}
