import { GymFacility, GymItem } from '@/features/gyms/types/gym.types';

const GOOGLE_PLACES_TEXT_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const GOOGLE_PLACES_NEARBY_URL = 'https://places.googleapis.com/v1/places:searchNearby';

const ALLOWED_PRIMARY_TYPES = new Set(['gym', 'fitness_center', 'sports_club', 'athletic_field']);

// Businesses frequently mis-tagged as "gym" or "fitness_center" on Google Maps
const HARD_NON_GYM_PATTERN =
  /\b(herbalife|helmet|helm|snack|snackiez|lapangan|futsal|aula|serba\s*guna|sanggar|club\s*house|clubhouse|kolam\s*renang|swimming\s*pool|badminton|bulu\s*tangkis|billiard|karate|taekwondo|pencak\s*silat|dojo|barbershop|apotek|warung|kafe|cafe|coffee|restoran|resto|hotel|kost|apartemen|perumahan|sekolah|masjid|gereja)\b/i;

const SOFT_NON_GYM_PATTERN = /\b(fc|salon|spa|massage|klinik|clinic|aerobic|aerobik|senam|zumba|yoga|pilates|taman|park|gor|tennis|tenis|basket|sport\s*club|club)\b/i;

const EXPLICIT_GYM_NAME_PATTERN =
  /\b(gym|fitness|fitnes|fit\s*hub|fithub|crossfit|barbell|weightlifting|powerlifting|bodybuilding|calisthenics|workout|muscle|iron|athletic|athlos|fitx|ftl|wefitness|absolutefit|body\s*fit)\b/i;

// Curated dark athletic gym photos for fallback if a place doesn't provide photos
const GYM_FALLBACK_IMAGES = [
  'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1540497077202-7c8a3999166f?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1574680096145-d05b474e2155?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1584735935682-2f2b69dff9d2?auto=format&fit=crop&w=1000&q=80',
];

interface GooglePlaceLocation {
  latitude: number;
  longitude: number;
}

interface GooglePlacePhoto {
  name: string;
  widthPx: number;
  heightPx: number;
  authorAttributions?: {
    displayName: string;
    uri: string;
    photoUri: string;
  }[];
}

interface GooglePlaceOpeningHours {
  openNow?: boolean;
  weekdayDescriptions?: string[];
}

interface GooglePlace {
  id: string;
  displayName?: {
    text: string;
    languageCode?: string;
  };
  formattedAddress?: string;
  location?: GooglePlaceLocation;
  rating?: number;
  userRatingCount?: number;
  currentOpeningHours?: GooglePlaceOpeningHours;
  regularOpeningHours?: GooglePlaceOpeningHours;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  photos?: GooglePlacePhoto[];
  primaryType?: string;
  types?: string[];
}

/**
 * Filters out non-gym venues (Herbalife clubs, helmet/snack shops, futsal fields,
 * multipurpose halls, sanggar, clubhouses, etc.) that are often mis-tagged as `gym` on Google Maps.
 */
function isLikelyRealGym(place: GooglePlace): boolean {
  const name = place.displayName?.text?.trim() || '';
  if (!name) return false;

  if (HARD_NON_GYM_PATTERN.test(name)) {
    return false;
  }

  const hasExplicitGymName = EXPLICIT_GYM_NAME_PATTERN.test(name);

  if (place.primaryType && !ALLOWED_PRIMARY_TYPES.has(place.primaryType) && !hasExplicitGymName) {
    return false;
  }

  if (SOFT_NON_GYM_PATTERN.test(name) && !hasExplicitGymName) {
    return false;
  }

  return true;
}

/**
 * Calculates straight-line distance in meters using Haversine formula
 */
function calculateHaversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in meters
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Fetch nearby gyms from Google Places API (New)
 */
export async function fetchNearbyGymsFromGooglePlaces(
  latitude: number,
  longitude: number,
  radiusMeters: number = 8000
): Promise<GymItem[]> {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY?.trim();

  if (!apiKey) {
    console.warn('[Google Places] EXPO_PUBLIC_GOOGLE_PLACES_API_KEY is missing in .env');
    return [];
  }

  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.location',
    'places.rating',
    'places.userRatingCount',
    'places.currentOpeningHours',
    'places.regularOpeningHours',
    'places.nationalPhoneNumber',
    'places.internationalPhoneNumber',
    'places.websiteUri',
    'places.photos',
    'places.primaryType',
    'places.types',
  ].join(',');

  const headers = {
    'Content-Type': 'application/json',
    'X-Goog-Api-Key': apiKey,
    'X-Goog-FieldMask': fieldMask,
  };

  try {
      // 1. Prefer Text Search with strict gym typing so mis-tagged venues
      //    (e.g. Herbalife clubs, helmet/snack shops, futsal fields, halls) are excluded by Google.
      const textSearchPayload = {
        textQuery: 'gym fitness',
        includedType: 'gym',
        strictTypeFiltering: true,
        maxResultCount: 20,
        locationBias: {
          circle: {
            center: {
              latitude,
              longitude,
            },
            radius: radiusMeters,
          },
        },
        rankPreference: 'DISTANCE',
      };

      let rawPlaces: GooglePlace[] = [];

      const textResponse = await fetch(GOOGLE_PLACES_TEXT_SEARCH_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(textSearchPayload),
      });

    if (textResponse.ok) {
      const textData = await textResponse.json();
      rawPlaces = (textData.places || []).filter(isLikelyRealGym);
    } else {
      const errorText = await textResponse.text();
      console.warn(`[Google Places Text Search ${textResponse.status}]`, errorText);
    }

    // 2. Fallback to Nearby Search using primary types only if Text Search returns nothing
    if (rawPlaces.length === 0) {
      const nearbyPayload = {
        includedPrimaryTypes: ['gym', 'fitness_center'],
        maxResultCount: 20,
        locationRestriction: {
          circle: {
            center: {
              latitude,
              longitude,
            },
            radius: radiusMeters,
          },
        },
        rankPreference: 'DISTANCE',
      };

        const nearbyResponse = await fetch(GOOGLE_PLACES_NEARBY_URL, {
          method: 'POST',
          headers,
          body: JSON.stringify(nearbyPayload),
        });

        if (!nearbyResponse.ok) {
          const errorText = await nearbyResponse.text();
          console.error(`[Google Places Error ${nearbyResponse.status}]`, errorText);
          throw new Error(`Google Places API error: ${nearbyResponse.statusText}`);
        }

        const nearbyData = await nearbyResponse.json();
        const nearbyPlaces: GooglePlace[] = nearbyData.places || [];
        const strictNearby = nearbyPlaces.filter(isLikelyRealGym);
        rawPlaces =
          strictNearby.length > 0
            ? strictNearby
            : nearbyPlaces.filter((p) => !HARD_NON_GYM_PATTERN.test(p.displayName?.text || ''));
      }

    // Compute distances, apply radius bound (with fallback if remote area), and sort closest-first
    const placesWithDistance = rawPlaces.map((place) => {
        const placeLat = place.location?.latitude;
        const placeLng = place.location?.longitude;
        const distanceMeters =
          placeLat !== undefined && placeLng !== undefined
            ? calculateHaversineDistanceMeters(latitude, longitude, placeLat, placeLng)
            : 0;
        return { place, distanceMeters };
      });

      const withinRadius = placesWithDistance.filter((item) => item.distanceMeters <= radiusMeters);
      const finalPlaces = (withinRadius.length > 0 ? withinRadius : placesWithDistance).sort(
        (a, b) => a.distanceMeters - b.distanceMeters
      );

      return finalPlaces.map(({ place, distanceMeters }, index) => {
        const placeLat = place.location?.latitude;
        const placeLng = place.location?.longitude;
        const distKm = (distanceMeters / 1000).toFixed(1);

        // Extract photo URL if available
        let imageUrl = GYM_FALLBACK_IMAGES[index % GYM_FALLBACK_IMAGES.length];
        if (place.photos && place.photos.length > 0) {
          const photoRef = place.photos[0].name; // e.g. "places/{PLACE_ID}/photos/{PHOTO_ID}"
          imageUrl = `https://places.googleapis.com/v1/${photoRef}/media?maxHeightPx=600&maxWidthPx=800&key=${apiKey}`;
        }

        // Rating & Reviews
        const rating = place.rating !== undefined ? place.rating.toFixed(1) : '4.5';
        const reviewCount = place.userRatingCount || 0;

        // Status Buka / Tutup
        const isOpenNow = place.currentOpeningHours?.openNow;
        let openHoursText = 'Hours not specified';
        if (isOpenNow === true) {
          openHoursText = 'Open Now';
        } else if (isOpenNow === false) {
          openHoursText = 'Closed';
        }

        // Check if open 24 hours
        const weekdayDescs =
          place.currentOpeningHours?.weekdayDescriptions ||
          place.regularOpeningHours?.weekdayDescriptions ||
          [];
        const is24Hours = weekdayDescs.some((desc) => desc.toLowerCase().includes('open 24 hours'));
        if (is24Hours) {
          openHoursText = 'Open 24 Hours';
        }

        // Deterministic badge
        let badge = `${distKm} KM`;
        if (is24Hours) {
          badge = '24/7';
        } else if (place.rating && place.rating >= 4.7) {
          badge = 'TOP RATED';
        } else if (index === 0) {
          badge = 'CLOSEST';
        }

        // Feature tags
        const tags: string[] = ['Gym', 'Free Weights'];
        if (is24Hours) tags.push('24/7 Access');
        if (place.rating && place.rating >= 4.6) tags.push('Top Rated');
        if (place.types?.includes('health')) tags.push('Recovery');

        // Facilities
        const facilities: GymFacility[] = [
          {
            id: '1',
            icon: 'barbell-outline',
            iconType: 'ionicons',
            description: 'Free Weights & Strength Equipment Area',
          },
          {
            id: '2',
            icon: 'dumbbell',
            iconType: 'material',
            description: 'Full Dumbbell & Resistance Machine Suite',
          },
          {
            id: '3',
            icon: 'time-outline',
            iconType: 'ionicons',
            description: is24Hours ? 'Open 24 Hours Access' : openHoursText,
          },
        ];

        if (place.formattedAddress) {
          facilities.push({
            id: '4',
            icon: 'location-outline',
            iconType: 'ionicons',
            description: place.formattedAddress,
          });
        }

        const formattedAddress = place.formattedAddress || 'Location available on map';

        return {
          id: place.id,
          name: place.displayName?.text || 'Fitness Center',
          rating,
          reviewCount,
          distance: `${distKm} km away`,
          distanceMeters,
          badge,
          tags,
          address: formattedAddress,
          formattedAddress,
          latitude: placeLat,
          longitude: placeLng,
          tel: place.nationalPhoneNumber || place.internationalPhoneNumber || '',
          website: place.websiteUri || '',
          imageUrl,
          facilities,
          openHours: openHoursText,
          isOpenNow: isOpenNow ?? true,
        };
      });
    } catch (error) {
      console.error('[fetchNearbyGymsFromGooglePlaces] Network error:', error);
      throw error;
    }
  }

