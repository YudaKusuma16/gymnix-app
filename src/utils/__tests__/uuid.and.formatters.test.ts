import {
  capitalizeWords,
  formatElapsedSeconds,
  formatRestSeconds,
} from '@/utils/formatters';
import {
  generateUuidV4,
  isValidUuid,
  toDeterministicUuid,
} from '@/utils/uuid';

describe('uuid utilities', () => {
  it('generates valid RFC 4122 v4 UUIDs', () => {
    const id1 = generateUuidV4();
    const id2 = generateUuidV4();

    expect(isValidUuid(id1)).toBe(true);
    expect(isValidUuid(id2)).toBe(true);
    expect(id1).not.toBe(id2);
  });

  it('validates UUID strings accurately', () => {
    expect(isValidUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isValidUuid('ws_1796658000_abcd')).toBe(false);
    expect(isValidUuid('')).toBe(false);
    expect(isValidUuid(null)).toBe(false);
  });

  it('converts legacy ws_ and set IDs into deterministic valid UUIDs without minus signs', () => {
    const legacySessionId = 'ws_1796658000_abcd';
    const convertedOnce = toDeterministicUuid(legacySessionId);
    const convertedTwice = toDeterministicUuid(legacySessionId);

    expect(isValidUuid(convertedOnce)).toBe(true);
    expect(convertedOnce).not.toContain('--');
    expect(convertedOnce).toBe(convertedTwice);
  });

  it('preserves already-valid UUIDs lowercased', () => {
    const existing = '550E8400-E29B-41D4-A716-446655440000';
    expect(toDeterministicUuid(existing)).toBe(existing.toLowerCase());
  });
});

describe('formatters utilities', () => {
  it('capitalizes words properly and handles empty strings', () => {
    expect(capitalizeWords('barbell bench press')).toBe('Barbell Bench Press');
    expect(capitalizeWords('')).toBe('');
  });

  it('formats elapsed seconds as HH:MM:SS', () => {
    expect(formatElapsedSeconds(0)).toBe('00:00:00');
    expect(formatElapsedSeconds(65)).toBe('00:01:05');
    expect(formatElapsedSeconds(3661)).toBe('01:01:01');
  });

  it('formats rest seconds as MM:SS', () => {
    expect(formatRestSeconds(90)).toBe('01:30');
    expect(formatRestSeconds(5)).toBe('00:05');
  });
});
