import { canonicalTimeZone } from '../events/event-time';

/** First valid IANA zone of the candidates, else UTC. */
export function resolveTimeZone(
  ...candidates: (string | null | undefined)[]
): string {
  for (const c of candidates) {
    const tz = c ? canonicalTimeZone(c) : null;
    if (tz) return tz;
  }
  return 'UTC';
}

/** "Friday 1 January 2027 at 14:30" in the given zone (the zone name is added by the template). */
export function formatWhen(start: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: resolveTimeZone(timeZone),
  }).format(start);
}
