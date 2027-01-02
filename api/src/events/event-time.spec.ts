import { canonicalTimeZone, isConcluded } from './event-time';

describe('canonicalTimeZone', () => {
  it('accepts IANA names and canonicalises the case', () => {
    expect(canonicalTimeZone('Europe/Paris')).toBe('Europe/Paris');
    expect(canonicalTimeZone('europe/paris')).toBe('Europe/Paris');
    expect(canonicalTimeZone('UTC')).toBe('UTC');
  });

  it('refuses offsets, unknown zones and junk', () => {
    expect(canonicalTimeZone('+01:00')).toBeNull();
    expect(canonicalTimeZone('Mars/Base')).toBeNull();
    expect(canonicalTimeZone('')).toBeNull();
    expect(canonicalTimeZone('Europe/Paris; DROP TABLE')).toBeNull();
  });
});

describe('isConcluded', () => {
  it('is true only when the end is in the past', () => {
    const now = Date.parse('2027-01-01T12:00:00Z');
    expect(isConcluded(new Date('2027-01-01T11:59:59Z'), now)).toBe(true);
    expect(isConcluded(new Date('2027-01-01T12:00:00Z'), now)).toBe(false);
    expect(isConcluded(new Date('2027-01-01T12:00:01Z'), now)).toBe(false);
  });
});
