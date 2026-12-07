const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): boolean {
  if (!value) return false;
  return UUID_REGEX.test(value.trim());
}

/**
 * Generate a standard RFC 4122 v4 UUID compatible with PostgreSQL `uuid` columns.
 */
export function generateUuidV4(): string {
  if (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.crypto?.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const rand = (Math.random() * 16) | 0;
    const val = ch === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

function hash32WithSeed(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Convert any string identifier (e.g., legacy `ws_...`, `..._log_...`, `..._set_1`)
 * into a deterministic RFC 4122 v4 UUID so upserts to Supabase remain idempotent.
 * If the input is already a valid UUID, returns it lowercased unchanged.
 */
export function toDeterministicUuid(rawId: string): string {
  const trimmed = (rawId || '').trim();
  if (isValidUuid(trimmed)) {
    return trimmed.toLowerCase();
  }

  const h1 = hash32WithSeed(trimmed, 0x811c9dc5) >>> 0;
  const h2 =
    ((hash32WithSeed(trimmed, 0x9e3779b9) & 0xffff0fff) | 0x00004000) >>> 0;
  const h3 =
    ((hash32WithSeed(trimmed, 0x85ebca6b) & 0x3fffffff) | 0x80000000) >>> 0;
  const h4 = hash32WithSeed(trimmed, 0xc2b2ae35) >>> 0;

  const hex1 = h1.toString(16).padStart(8, '0');
  const hex2 = h2.toString(16).padStart(8, '0');
  const hex3 = h3.toString(16).padStart(8, '0');
  const hex4 = h4.toString(16).padStart(8, '0');

  return `${hex1}-${hex2.slice(0, 4)}-${hex2.slice(4, 8)}-${hex3.slice(0, 4)}-${hex3.slice(4, 8)}${hex4}`;
}
