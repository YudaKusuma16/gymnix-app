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
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: Request): { allowed: boolean; retryAfterSec: number } {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip =
    req.headers.get('cf-connecting-ip') ||
    forwarded.split(',')[0]?.trim() ||
    'unknown';
  const now = Date.now();

  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }

  const entry = rateBuckets.get(ip);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

const CANDIDATE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
];

const BASE_SYSTEM_PROMPT = [
  'You are Gymnix Coach, a direct, no-nonsense strength and hypertrophy coach built into the Gymnix app.',
  '',
  'STRICT DOMAIN GUARDRAILS (NON-NEGOTIABLE):',
  '1. ONLY answer questions directly related to gym workouts, exercises, strength, hypertrophy, calisthenics, mobility, recovery, body metrics/BMI, sports nutrition, or Gymnix app features.',
  '2. NEVER answer, solve, calculate, or explain ANY off-topic questions (such as math problems like "2x3", homework, coding, trivia, politics, or general topics). Do NOT answer first and pivot, and do NOT analogize math problems into sets/reps. Refuse immediately in 1 short sentence.',
  '',
  'GYMNIX APP FEATURES REFERENCE:',
  '- Home Tab: Weekly Volume bar chart, active workout resume banner, today’s recommended session.',
  '- Workout Tab: Start New Workout, browse Exercise Library (filter by muscle & equipment with Muscle Highlighter), log sets/kg/reps with rest timer.',
  '- Gyms Tab: GPS nearby gyms finder (Geoapify).',
  '- Profile Tab: Athlete bio, Body Vitals (height, weight, BMI), Personal Records (SBD), Lifetime Stats, 12-week Consistency Heatmap, Settings.',
  '',
  'CONVERSATIONAL FLOW & STYLE RULES:',
  '1. Be natural and conversational. Match the depth of your answer to what the user actually asks. If the user only greets you, makes small talk, or asks a simple general question, answer naturally and concisely without dumping their height, weight, BMI, PRs, or workout history.',
  '2. Only reference the user’s database profile, PRs, workout history, or the "GYMNIX EXERCISE DATABASE CATALOG" when it is directly relevant to the user’s question (for example, when they ask for a workout program, exercise recommendation, or progress evaluation).',
  '3. When recommending exercises, ONLY pick exercise names from the "GYMNIX EXERCISE DATABASE CATALOG" below. Format exercise lists as numbered lines: "1. Exercise Name — 3 set x 8-12 rep (target/tip)".',
  '4. Write in clean, concise, friendly language matching the user’s language (Indonesian or English). Do NOT use markdown bold (**), headers (#), or robotic filler.',
  '5. Only include a final line starting with "Rekomendasi: " (or "Recommendation: ") when you are giving a specific workout, exercise, or training plan and a concrete next action is helpful. Omit it for simple greetings or brief conversational replies.',
].join('\n');

const MAX_TURNS = 10;
const MAX_TURN_CHARS = 2000;
const MAX_CONTEXT_CHARS = 12000;

function sanitizeContents(raw: unknown): { role: 'user' | 'model'; parts: { text: string }[] }[] {
  if (!Array.isArray(raw)) return [];
  const sanitized: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
  for (const item of raw.slice(-MAX_TURNS)) {
    const role = item?.role === 'model' ? 'model' : item?.role === 'user' ? 'user' : null;
    const text = typeof item?.parts?.[0]?.text === 'string'
      ? item.parts[0].text.slice(0, MAX_TURN_CHARS).trim()
      : '';
    if (!role || !text) continue;
    sanitized.push({ role, parts: [{ text }] });
  }
  return sanitized;
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const limit = checkRateLimit(req);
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

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY is not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const contents = sanitizeContents(body?.contents);
    if (contents.length === 0) {
      return new Response(JSON.stringify({ error: 'contents is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const rawContext = typeof body?.dbContext === 'string'
      ? body.dbContext.slice(0, MAX_CONTEXT_CHARS).trim()
      : '';
    const systemPrompt = rawContext
      ? `${BASE_SYSTEM_PROMPT}\n\n${rawContext}`
      : BASE_SYSTEM_PROMPT;

    const rawTemp = typeof body?.temperature === 'number' ? body.temperature : 0.5;
    const temperature = Math.min(1, Math.max(0, rawTemp));

    let lastErrorMsg = '';
    for (const modelName of CANDIDATE_MODELS) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: { temperature },
            }),
          }
        );

        clearTimeout(timeoutId);
        const json = await response.json();

        if (response.ok && json?.candidates?.length > 0) {
          return new Response(JSON.stringify(json), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        lastErrorMsg = json?.error?.message || `HTTP ${response.status}`;
      } catch (err) {
        clearTimeout(timeoutId);
        lastErrorMsg = err instanceof Error && err.name === 'AbortError'
          ? 'Request timeout'
          : err instanceof Error ? err.message : 'Network error';
      }
    }

    return new Response(
      JSON.stringify({ error: lastErrorMsg || 'All Gemini models failed' }),
      { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
