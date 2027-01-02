import { formatWhen, resolveTimeZone } from './reminder-format';

describe('resolveTimeZone', () => {
  it('takes the first valid zone, else UTC', () => {
    expect(resolveTimeZone(null, 'europe/paris')).toBe('Europe/Paris');
    expect(resolveTimeZone('Mars/Base', undefined, 'Asia/Tokyo')).toBe(
      'Asia/Tokyo',
    );
    expect(resolveTimeZone(null, 'nope')).toBe('UTC');
    expect(resolveTimeZone()).toBe('UTC');
  });
});

describe('formatWhen', () => {
  const start = new Date('2027-01-01T14:30:00Z');
  it('shows the time in the requested zone', () => {
    expect(formatWhen(start, 'UTC')).toContain('14:30');
    expect(formatWhen(start, 'Europe/Paris')).toContain('15:30');
    expect(formatWhen(start, 'Asia/Tokyo')).toContain('23:30');
    expect(formatWhen(start, 'UTC')).toContain('1 January 2027');
  });
  it('falls back to UTC for a bad zone', () => {
    expect(formatWhen(start, 'Mars/Base')).toContain('14:30');
  });
});
