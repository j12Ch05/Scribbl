export const MAX_DURATION_MIN = 43_200; // 30 days
export const MAX_RANGE_DAYS = 93;

/** The canonical IANA name, or null when the input is not an IANA zone (offsets like "+01:00" are refused). */
export function canonicalTimeZone(tz: string): string | null {
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(tz)) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz }).resolvedOptions()
      .timeZone;
  } catch {
    return null;
  }
}

/** An event is concluded once its end is in the past. */
export const isConcluded = (endAt: Date, now: number = Date.now()): boolean =>
  endAt.getTime() < now;
