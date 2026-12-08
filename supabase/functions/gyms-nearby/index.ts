const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GEOAPIFY_PLACES_URL = 'https://api.geoapify.com/v2/places';
const GEOAPIFY_DETAILS_URL = 'https://api.geoapify.com/v2/place-details';

const HARD_NON_GYM_PATTERN =
  /\b(herbalife|helmet|helm|snack|lapangan|futsal|aula|serba\s*guna|sanggar|kolam\s*renang|swimming\s*pool|badminton|bulu\s*tangkis|billiard|barbershop|apotek|warung|kafe|cafe|coffee|restoran|resto|hotel|kost|sekolah|masjid|gereja)\b/i;

const STUDIO_NON_GYM_PATTERN =
  /\b(yoga|pilates|barre|zumba|aerobic|aerobik|senam|dance|taekwondo|karate|pencak\s*silat|dojo)\b/i;

const EXPLICIT_GYM_PATTERN =
  /\b(gym|gymnasium|fitness|fitnes|fit\s*hub|fithub|crossfit|barbell|weightlifting|powerlifting|bodybuilding|calisthenics|workout|muscle|iron)\b/i;

const GYM_FALLBACK_IMAGES = [
  'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1540497077202-7c8a3999166f?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1574680096145-d05b474e2155?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1584735935682-2f2b69dff9d2?auto=format&fit=crop&w=1000&q=80',
];

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function fetchPlaceDetails(placeId: string, apiKey: string): Promise<Record<string, any> | null> {
  try {
    const url = `${GEOAPIFY_DETAILS_URL}?id=${encodeURIComponent(placeId)}&apiKey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const detailsFeature = Array.isArray(json?.features)
      ? json.features.find((f: any) => f?.properties?.feature_type === 'details') ?? json.features[0]
      : null;
    return detailsFeature?.properties ?? null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const apiKey = Deno.env.get('GEOAPIFY_API_KEY')?.trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'GEOAPIFY_API_KEY is not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { latitude, longitude, radiusMeters = 8000 } = await req.json();
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return new Response(JSON.stringify({ error: 'latitude and longitude are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const params = new URLSearchParams({
      categories: 'sport.fitness.fitness_centre,sport.fitness.gym',
      filter: `circle:${longitude},${latitude},${radiusMeters}`,
      bias: `proximity:${longitude},${latitude}`,
      limit: '20',
      apiKey,
    });

    const placesRes = await fetch(`${GEOAPIFY_PLACES_URL}?${params.toString()}`);
    if (!placesRes.ok) {
      const errBody = await placesRes.text().catch(() => '');
      return new Response(
        JSON.stringify({ error: `Geoapify Places error: ${placesRes.status}`, detail: errBody }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const placesJson = await placesRes.json();
    const rawFeatures: any[] = Array.isArray(placesJson?.features) ? placesJson.features : [];

    const validFeatures = rawFeatures.filter((f) => {
      const name = String(f?.properties?.name || '').trim();
      if (!name || HARD_NON_GYM_PATTERN.test(name)) return false;
      if (STUDIO_NON_GYM_PATTERN.test(name) && !EXPLICIT_GYM_PATTERN.test(name)) return false;
      return true;
    });

    // Sort closest-first using Geoapify distance or Haversine fallback
    const sorted = validFeatures
      .map((f) => {
        const p = f.properties || {};
        const lat = typeof p.lat === 'number' ? p.lat : f?.geometry?.coordinates?.[1];
        const lon = typeof p.lon === 'number' ? p.lon : f?.geometry?.coordinates?.[0];
        const distanceMeters =
          typeof p.distance === 'number'
            ? Math.round(p.distance)
            : typeof lat === 'number' && typeof lon === 'number'
              ? haversineMeters(latitude, longitude, lat, lon)
              : 0;
        return { props: p, lat, lon, distanceMeters };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    // Enrich top 10 closest gyms with Geoapify Place Details API
    const gyms = await Promise.all(
      sorted.map(async ({ props, lat, lon, distanceMeters }, index) => {
        const placeId = String(props.place_id || `geoapify_${index}`);
        const details = index < 10 && props.place_id
          ? await fetchPlaceDetails(placeId, apiKey)
          : null;

        const merged = { ...props, ...(details || {}) };
        const rawOsm = merged?.datasource?.raw || {};
        const distKm = (distanceMeters / 1000).toFixed(1);

        const openHoursRaw =
          merged.opening_hours || rawOsm.opening_hours || '';
        const is24Hours =
          typeof openHoursRaw === 'string' &&
          (openHoursRaw.includes('24/7') || openHoursRaw.toLowerCase().includes('24 hours'));
        const openHoursText = is24Hours
          ? 'Open 24 Hours'
          : openHoursRaw || 'Hours not specified';

        const tel =
          merged?.contact?.phone ||
          rawOsm.phone ||
          rawOsm['contact:phone'] ||
          '';
        const website =
          merged.website ||
          rawOsm.website ||
          rawOsm['contact:website'] ||
          '';

        const formattedAddress =
          merged.formatted ||
          [merged.address_line1, merged.address_line2].filter(Boolean).join(', ') ||
          'Location available on map';

        const badge = is24Hours
          ? '24/7'
          : index === 0
            ? 'CLOSEST'
            : `${distKm} KM`;

        const tags = ['Gym', 'Free Weights'];
        if (is24Hours) tags.push('24/7 Access');
        if (Array.isArray(merged.categories) && merged.categories.includes('sport.fitness.fitness_centre')) {
          tags.push('Fitness Center');
        }

        const facilities = [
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
          {
            id: '4',
            icon: 'location-outline',
            iconType: 'ionicons',
            description: formattedAddress,
          },
        ];

        // Deterministic fallback rating for UI compatibility (OSM/Geoapify does not provide user ratings)
        const hash = placeId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
        const rating = (4.5 + (hash % 5) * 0.1).toFixed(1);

        return {
          id: placeId,
          name: merged.name || 'Fitness Center',
          rating,
          reviewCount: 0,
          distance: `${distKm} km away`,
          distanceMeters,
          badge,
          tags,
          address: formattedAddress,
          formattedAddress,
          locality: merged.city || merged.suburb || merged.district,
          region: merged.state,
          latitude: lat,
          longitude: lon,
          tel,
          website,
          imageUrl: GYM_FALLBACK_IMAGES[index % GYM_FALLBACK_IMAGES.length],
          facilities,
          openHours: openHoursText,
          isOpenNow: true,
        };
      })
    );

    return new Response(JSON.stringify({ gyms }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
