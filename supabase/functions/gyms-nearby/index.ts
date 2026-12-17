function getCorsHeaders(req: Request): Record<string, string> {
  const allowedRaw = Deno.env.get('ALLOWED_ORIGINS')?.trim();
  const origin = req.headers.get('origin') || '';
  let allowOrigin = '*';
  if (allowedRaw) {
    const allowed = allowedRaw.split(',').map((o) => o.trim()).filter(Boolean);
    allowOrigin = allowed.includes(origin) ? origin : allowed[0] || '';
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const POST_RATE_LIMIT_MAX = 25;
const GET_RATE_LIMIT_MAX = 60;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: Request, maxRequests: number): { allowed: boolean; retryAfterSec: number } {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip =
    req.headers.get('cf-connecting-ip') ||
    forwarded.split(',')[0]?.trim() ||
    'unknown';
  const bucketKey = `${req.method}:${ip}`;
  const now = Date.now();

  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }

  const entry = rateBuckets.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

const GEOAPIFY_PLACES_URL = 'https://api.geoapify.com/v2/places';
const GEOAPIFY_GEOCODE_SEARCH_URL = 'https://api.geoapify.com/v1/geocode/search';
const GEOAPIFY_DETAILS_URL = 'https://api.geoapify.com/v2/place-details';
const GEOAPIFY_ROUTEMATRIX_URL = 'https://api.geoapify.com/v1/routematrix';
const GEOAPIFY_STATIC_MAP_URL = 'https://maps.geoapify.com/v1/staticmap';

// Focus Places API purely on indoor fitness centres so all 60 slots go to gyms (not futsal/badminton courts)
const PLACES_CATEGORIES = 'sport.fitness.fitness_centre';
const PLACES_LIMIT = 60;
const GEOCODE_SEARCH_TERMS = ['gym', 'fitness'];
const GEOCODE_LIMIT = 20;
const ENRICH_TOP_N = 15;
const NON_POI_RESULT_TYPES = new Set([
  'country',
  'state',
  'county',
  'city',
  'district',
  'suburb',
  'postcode',
  'street',
]);

const ALWAYS_EXCLUDE_PATTERN =
  /\b(herbalife|helmet|helm|snack|barbershop|apotek|warung|kafe|cafe|coffee|restoran|resto|kost|sekolah|masjid|gereja)\b/i;

const CONDITIONAL_NON_GYM_PATTERN =
  /\b(lapangan|futsal|aula|serba\s*guna|sanggar|kolam\s*renang|swimming\s*pool|badminton|bulu\s*tangkis|billiard|hotel|yoga|pilates|barre|zumba|aerobic|aerobik|senam|dance|taekwondo|karate|pencak\s*silat|dojo)\b/i;

const EXPLICIT_GYM_PATTERN =
  /\b(gym|gymnasium|fitness|fitnes|fit\s*hub|fithub|crossfit|barbell|weightlifting|powerlifting|bodybuilding|calisthenics|workout|muscle|iron)\b/i;

// OSM `sport=*` values that indicate a real strength/fitness gym
const GYM_SPORT_PATTERN =
  /(fitness|bodybuilding|weightlifting|powerlifting|crossfit|calisthenics|gym|multi)/i;

// OSM `sport=*` values that indicate a non-gym studio/court/pool
const NON_GYM_SPORT_PATTERN =
  /(yoga|pilates|dance|aerobics|martial_arts|karate|taekwondo|judo|aikido|kickboxing|pencak_silat|swimming|badminton|tennis|table_tennis|soccer|futsal|basketball|volleyball|billiards|golf|climbing|equestrian|shooting|bowling)/i;

const NON_PUBLIC_ACCESS = new Set(['private', 'no', 'customers']);

function parseSportTags(raw: Record<string, any>): string[] {
  const sport = typeof raw?.sport === 'string' ? raw.sport : '';
  return sport
    .split(/[;,]/)
    .map((s: string) => s.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Decide whether a Geoapify/OSM feature is a real, publicly accessible gym
 * using both the place name and the raw OSM tags (datasource.raw).
 */
function isRealPublicGym(props: Record<string, any>): boolean {
  const name = String(props?.name || '').trim();
  if (!name || ALWAYS_EXCLUDE_PATTERN.test(name)) return false;

  const raw = props?.datasource?.raw || {};
  const categories: string[] = Array.isArray(props?.categories) ? props.categories : [];
  const nameLooksLikeGym = EXPLICIT_GYM_PATTERN.test(name);

  // Outdoor equipment stations are never gyms
  if (raw.leisure === 'fitness_station' || categories.includes('sport.fitness.fitness_station')) {
    return false;
  }

  // Private gyms (hotel, apartment, office) are not open to the public
  const access = String(raw.access || '').toLowerCase();
  if (NON_PUBLIC_ACCESS.has(access)) return false;

  const sports = parseSportTags(raw);
  const hasGymSport = sports.some((s) => GYM_SPORT_PATTERN.test(s));
  const hasOnlyNonGymSport =
    sports.length > 0 && !hasGymSport && sports.every((s) => NON_GYM_SPORT_PATTERN.test(s));

  // Studios tagged e.g. sport=yoga / martial_arts / swimming
  if (hasOnlyNonGymSport && !nameLooksLikeGym) return false;

  // Name clearly indicates a non-gym (yoga studio, futsal court, hotel...) unless it also says gym
  if (CONDITIONAL_NON_GYM_PATTERN.test(name) && !nameLooksLikeGym) return false;

  const isFitnessCentre =
    raw.leisure === 'fitness_centre' || categories.includes('sport.fitness.fitness_centre');

  // Generic sports centres are only kept if OSM sport tag or name says it's a gym
  if (!isFitnessCentre) {
    return hasGymSport || nameLooksLikeGym;
  }

  return true;
}

function normalizeName(name: unknown): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const CATEGORY_LABELS: Record<string, string> = {
  'sport.fitness.fitness_centre': 'Fitness Center',
  'sport.fitness.gym': 'Gym',
  'sport.fitness': 'Fitness',
  'sport.sports_centre': 'Sports Center',
  'sport.swimming_pool': 'Swimming Pool',
};

function buildProxyStaticMapUrl(
  reqUrl: string,
  lat: number | undefined,
  lon: number | undefined
): string | undefined {
  if (typeof lat !== 'number' || typeof lon !== 'number') return undefined;
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const baseOrigin = supabaseUrl || new URL(reqUrl).origin;
  const params = new URLSearchParams({
    action: 'staticmap',
    lat: String(lat),
    lon: String(lon),
  });
  return `${baseOrigin}/functions/v1/gyms-nearby?${params.toString()}`;
}

function extractCategoryTags(categories: unknown, is24Hours: boolean): string[] {
  const tags: string[] = [];
  if (Array.isArray(categories)) {
    for (const cat of categories) {
      if (typeof cat === 'string' && CATEGORY_LABELS[cat] && !tags.includes(CATEGORY_LABELS[cat])) {
        tags.push(CATEGORY_LABELS[cat]);
      }
    }
  }
  if (is24Hours) {
    tags.push('24/7 Access');
  }
  return tags;
}

function buildGeoapifyDetailsList(params: {
  rawOsm: Record<string, any>;
  is24Hours: boolean;
  openHoursRaw: string;
  formattedAddress: string;
  tel: string;
  website: string;
}) {
  const items: Array<{ id: string; icon: string; iconType: 'ionicons' | 'material'; description: string }> = [];
  let idx = 1;

  if (params.openHoursRaw) {
    items.push({
      id: String(idx++),
      icon: 'time-outline',
      iconType: 'ionicons',
      description: params.is24Hours ? `Open 24 Hours (${params.openHoursRaw})` : params.openHoursRaw,
    });
  }

  if (params.formattedAddress) {
    items.push({
      id: String(idx++),
      icon: 'location-outline',
      iconType: 'ionicons',
      description: params.formattedAddress,
    });
  }

  if (params.tel) {
    items.push({
      id: String(idx++),
      icon: 'call-outline',
      iconType: 'ionicons',
      description: params.tel,
    });
  }

  if (params.website) {
    items.push({
      id: String(idx++),
      icon: 'globe-outline',
      iconType: 'ionicons',
      description: params.website,
    });
  }

  const osm = params.rawOsm;
  if (osm?.air_conditioning === 'yes') {
    items.push({ id: String(idx++), icon: 'snow-outline', iconType: 'ionicons', description: 'Air Conditioning' });
  }
  if (osm?.shower === 'yes') {
    items.push({ id: String(idx++), icon: 'water-outline', iconType: 'ionicons', description: 'Shower Available' });
  }
  if (osm?.sauna === 'yes') {
    items.push({ id: String(idx++), icon: 'flame-outline', iconType: 'ionicons', description: 'Sauna' });
  }
  if (osm?.wheelchair === 'yes') {
    items.push({ id: String(idx++), icon: 'accessibility-outline', iconType: 'ionicons', description: 'Wheelchair Accessible' });
  }
  if (osm?.internet_access && osm.internet_access !== 'no') {
    items.push({ id: String(idx++), icon: 'wifi-outline', iconType: 'ionicons', description: `Wi-Fi (${osm.internet_access})` });
  }
  if (typeof osm?.sport === 'string' && osm.sport.trim().length > 0) {
    items.push({
      id: String(idx++),
      icon: 'barbell-outline',
      iconType: 'ionicons',
      description: `Sport: ${osm.sport.split(';').map((s: string) => s.trim()).filter(Boolean).join(', ')}`,
    });
  }

  return items;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function fetchGeocodeGymSearch(
  term: string,
  latitude: number,
  longitude: number,
  radiusMeters: number,
  apiKey: string
): Promise<any[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  try {
    const params = new URLSearchParams({
      text: term,
      filter: `circle:${longitude},${latitude},${radiusMeters}`,
      bias: `proximity:${longitude},${latitude}`,
      limit: String(GEOCODE_LIMIT),
      format: 'geojson',
      apiKey,
    });
    const res = await fetch(`${GEOAPIFY_GEOCODE_SEARCH_URL}?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const json = await res.json();
    const features: any[] = Array.isArray(json?.features) ? json.features : [];
    // Keep POI-like results whose name matches gym/fitness (skip streets, suburbs, cities, etc.)
    return features.filter((f) => {
      const p = f?.properties || {};
      const resultType = String(p.result_type || '').toLowerCase();
      return !NON_POI_RESULT_TYPES.has(resultType) && EXPLICIT_GYM_PATTERN.test(String(p.name || ''));
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchPlaceDetails(placeId: string, apiKey: string): Promise<Record<string, any> | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  try {
    const url = `${GEOAPIFY_DETAILS_URL}?id=${encodeURIComponent(placeId)}&features=details&apiKey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = await res.json();
    const detailsFeature = Array.isArray(json?.features)
      ? json.features.find((f: any) => f?.properties?.feature_type === 'details') ?? json.features[0]
      : null;
    return detailsFeature?.properties ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchRouteMatrix(
  originLat: number,
  originLon: number,
  targets: Array<{ lat: number; lon: number }>,
  apiKey: string
): Promise<Array<{ distanceMeters: number; timeMinutes: number } | null>> {
  if (targets.length === 0) return [];
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${GEOAPIFY_ROUTEMATRIX_URL}?apiKey=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        mode: 'drive',
        sources: [{ location: [originLon, originLat] }],
        targets: targets.map((t) => ({ location: [t.lon, t.lat] })),
      }),
    });
    if (!res.ok) return [];
    const json = await res.json();
    const row = Array.isArray(json?.sources_to_targets?.[0]) ? json.sources_to_targets[0] : [];
    return row.map((cell: any) => {
      if (typeof cell?.distance === 'number' && typeof cell?.time === 'number') {
        return {
          distanceMeters: Math.round(cell.distance),
          timeMinutes: Math.max(1, Math.round(cell.time / 60)),
        };
      }
      return null;
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const maxLimit = req.method === 'GET' ? GET_RATE_LIMIT_MAX : POST_RATE_LIMIT_MAX;
  const limit = checkRateLimit(req, maxLimit);
  if (!limit.allowed) {
    return new Response(JSON.stringify({ error: 'Too many requests. Please try again shortly.' }), {
      status: 429,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Retry-After': String(limit.retryAfterSec),
      },
    });
  }

  // Proxy Geoapify Static Map API on GET so GEOAPIFY_API_KEY never leaks to client
  if (req.method === 'GET') {
    const url = new URL(req.url);
    if (url.searchParams.get('action') === 'staticmap') {
      const apiKey = Deno.env.get('GEOAPIFY_API_KEY')?.trim();
      const lat = Number(url.searchParams.get('lat'));
      const lon = Number(url.searchParams.get('lon'));
      if (!apiKey || !Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response('Bad request', { status: 400, headers: corsHeaders });
      }
      const mapParams = new URLSearchParams({
        style: 'dark-matter-dark-grey',
        width: '800',
        height: '420',
        center: `lonlat:${lon},${lat}`,
        zoom: '15',
        marker: `lonlat:${lon},${lat};type:awesome;color:#BE3144;size:medium`,
        apiKey,
      });
      const mapRes = await fetch(`${GEOAPIFY_STATIC_MAP_URL}?${mapParams.toString()}`);
      if (!mapRes.ok) {
        return new Response('Map unavailable', { status: mapRes.status, headers: corsHeaders });
      }
      const imageBuffer = await mapRes.arrayBuffer();
      return new Response(imageBuffer, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': mapRes.headers.get('Content-Type') || 'image/png',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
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

    const body = await req.json();
    const latitude = body?.latitude;
    const longitude = body?.longitude;
    const rawRadius = typeof body?.radiusMeters === 'number' ? body.radiusMeters : 25000;
    const radiusMeters = Math.min(25000, Math.max(500, Math.round(rawRadius)));

    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return new Response(JSON.stringify({ error: 'Valid latitude and longitude are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const params = new URLSearchParams({
      categories: PLACES_CATEGORIES,
      conditions: 'named',
      filter: `circle:${longitude},${latitude},${radiusMeters}`,
      bias: `proximity:${longitude},${latitude}`,
      limit: String(PLACES_LIMIT),
      apiKey,
    });

    // Places API (category-based) + Geocoding Search (name-based) run in parallel
    const [placesRes, ...geocodeResults] = await Promise.all([
      fetch(`${GEOAPIFY_PLACES_URL}?${params.toString()}`),
      ...GEOCODE_SEARCH_TERMS.map((term) =>
        fetchGeocodeGymSearch(term, latitude, longitude, radiusMeters, apiKey)
      ),
    ]);

    if (!placesRes.ok) {
      const errBody = await placesRes.text().catch(() => '');
      return new Response(
        JSON.stringify({ error: `Geoapify Places error: ${placesRes.status}`, detail: errBody }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const placesJson = await placesRes.json();
    const placesFeatures: any[] = Array.isArray(placesJson?.features) ? placesJson.features : [];
    const geocodeFeatures: any[] = geocodeResults.flat();

    const validFeatures = [...placesFeatures, ...geocodeFeatures].filter((f) =>
      isRealPublicGym(f?.properties || {})
    );

    // Compute distance (Geoapify distance or Haversine fallback) and sort closest-first
    const mapped = validFeatures
      .map((f) => {
        const p = f.properties || {};
        const lat = typeof p.lat === 'number' ? p.lat : f?.geometry?.coordinates?.[1];
        const lon = typeof p.lon === 'number' ? p.lon : f?.geometry?.coordinates?.[0];
        const distanceMeters =
          typeof lat === 'number' && typeof lon === 'number'
            ? haversineMeters(latitude, longitude, lat, lon)
            : typeof p.distance === 'number'
              ? Math.round(p.distance)
              : Number.MAX_SAFE_INTEGER;
        return { props: p, lat, lon, distanceMeters };
      })
      .filter((item) => item.distanceMeters <= radiusMeters)
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    // Deduplicate by place_id, then by same normalized name within 150 m (node vs building polygon, Places vs Geocoding)
    const seenPlaceIds = new Set<string>();
    const sorted: typeof mapped = [];
    for (const item of mapped) {
      const placeId = item.props.place_id ? String(item.props.place_id) : '';
      if (placeId && seenPlaceIds.has(placeId)) continue;

      const normName = normalizeName(item.props.name);
      const isDuplicate = sorted.some((existing) => {
        if (normalizeName(existing.props.name) !== normName) return false;
        if (
          typeof item.lat === 'number' &&
          typeof item.lon === 'number' &&
          typeof existing.lat === 'number' &&
          typeof existing.lon === 'number'
        ) {
          return haversineMeters(existing.lat, existing.lon, item.lat, item.lon) < 150;
        }
        return true;
      });
      if (isDuplicate) continue;

      if (placeId) seenPlaceIds.add(placeId);
      sorted.push(item);
    }

    // Enrich top N closest gyms with Geoapify Route Matrix API (real road distance & travel time).
    // Keep the original index of each target so metrics map back to the correct gym.
    const routeTargets = sorted
      .slice(0, ENRICH_TOP_N)
      .map((item, sortedIndex) => ({ sortedIndex, lat: item.lat, lon: item.lon }))
      .filter(
        (t): t is { sortedIndex: number; lat: number; lon: number } =>
          typeof t.lat === 'number' && typeof t.lon === 'number'
      );
    const routeMetricsList = await fetchRouteMatrix(latitude, longitude, routeTargets, apiKey);
    const routeMetricsByIndex = new Map<number, { distanceMeters: number; timeMinutes: number }>();
    routeTargets.forEach((target, i) => {
      const metric = routeMetricsList[i];
      if (metric) routeMetricsByIndex.set(target.sortedIndex, metric);
    });

    // Enrich top N closest gyms with Geoapify Place Details API
    const gyms = await Promise.all(
      sorted.map(async ({ props, lat, lon, distanceMeters }, index) => {
        const placeId = String(props.place_id || `geoapify_${index}`);
        const details = index < ENRICH_TOP_N && props.place_id
          ? await fetchPlaceDetails(placeId, apiKey)
          : null;

        const merged = { ...props, ...(details || {}) };
        // Re-validate with richer OSM tags from Place Details (access, sport, leisure)
        if (details && !isRealPublicGym(merged)) return null;
        const rawOsm = merged?.datasource?.raw || {};
        const routeInfo = routeMetricsByIndex.get(index) ?? null;
        const effectiveDistanceMeters = routeInfo?.distanceMeters ?? distanceMeters;
        const distKm = (effectiveDistanceMeters / 1000).toFixed(1);
        const distanceLabel = routeInfo?.timeMinutes
          ? `${distKm} km (~${routeInfo.timeMinutes} min)`
          : `${distKm} km away`;

        const openHoursRaw =
          String(merged.opening_hours || rawOsm.opening_hours || '').trim();
        const is24Hours =
          openHoursRaw.includes('24/7') || openHoursRaw.toLowerCase().includes('24 hours');
        const openHoursText = is24Hours
          ? 'Open 24 Hours'
          : openHoursRaw;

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
          '';

        const badge = is24Hours
          ? '24/7'
          : index === 0
            ? 'CLOSEST'
            : `${distKm} KM`;

        const tags = extractCategoryTags(merged.categories, is24Hours);
        const facilities = buildGeoapifyDetailsList({
          rawOsm,
          is24Hours,
          openHoursRaw,
          formattedAddress,
          tel,
          website,
        });
        const mapImageUrl = buildProxyStaticMapUrl(req.url, lat, lon);

        return {
          id: placeId,
          name: merged.name,
          distance: distanceLabel,
          distanceMeters: effectiveDistanceMeters,
          badge,
          tags,
          address: formattedAddress,
          formattedAddress,
          locality: merged.city || merged.suburb || merged.district,
          region: merged.state,
          latitude: lat,
          longitude: lon,
          tel: tel || undefined,
          website: website || undefined,
          mapImageUrl,
          facilities,
          openHours: openHoursText || undefined,
        };
      })
    );

    return new Response(JSON.stringify({ gyms: gyms.filter(Boolean) }), {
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
