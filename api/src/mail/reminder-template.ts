export type ReminderPayload = {
  kind: 'lead' | 'start';
  eventId: string;
  title: string;
  whenText: string;
  timeZone: string;
  durationMin: number;
  location: string | null;
  leadMin: number | null;
  appUrl: string;
};

export function isReminderPayload(x: unknown): x is ReminderPayload {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    (o.kind === 'lead' || o.kind === 'start') &&
    typeof o.eventId === 'string' &&
    typeof o.title === 'string' &&
    typeof o.whenText === 'string' &&
    typeof o.timeZone === 'string' &&
    typeof o.durationMin === 'number' &&
    (o.location === null || typeof o.location === 'string') &&
    (o.leadMin === null || typeof o.leadMin === 'number') &&
    typeof o.appUrl === 'string'
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** 45 -> "45 minutes", 90 -> "1 hour 30 minutes", 1440 -> "1 day". */
export function humanMinutes(total: number): string {
  if (total >= 1440 && total % 1440 === 0) return plural(total / 1440, 'day');
  if (total >= 60) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m === 0
      ? plural(h, 'hour')
      : `${plural(h, 'hour')} ${plural(m, 'minute')}`;
  }
  return plural(total, 'minute');
}

const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, ' ').trim();
const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function renderReminder(p: ReminderPayload): {
  subject: string;
  text: string;
  html: string;
} {
  const title = oneLine(p.title);
  const location = p.location ? oneLine(p.location) : null;
  const soon = p.kind === 'lead' && p.leadMin !== null && p.leadMin > 0;
  const subject = soon
    ? `Reminder: "${title}" starts in ${humanMinutes(p.leadMin ?? 0)}`
    : `"${title}" is starting now`;
  const intro = soon
    ? `Your event starts in ${humanMinutes(p.leadMin ?? 0)}.`
    : 'Your event is starting now.';
  const when = `${p.whenText} (${p.timeZone})`;

  const text = [
    intro,
    '',
    `Event: ${title}`,
    `When: ${when}`,
    `Duration: ${humanMinutes(p.durationMin)}`,
    ...(location ? [`Where: ${location}`] : []),
    ...(p.appUrl ? ['', `Open Scribbl Week: ${p.appUrl}`] : []),
  ].join('\n');

  const html = [
    `<p>${escapeHtml(intro)}</p>`,
    `<p><strong>${escapeHtml(title)}</strong><br>` +
      `When: ${escapeHtml(when)}<br>` +
      `Duration: ${escapeHtml(humanMinutes(p.durationMin))}` +
      (location ? `<br>Where: ${escapeHtml(location)}` : '') +
      '</p>',
    ...(p.appUrl
      ? [`<p><a href="${escapeHtml(p.appUrl)}">Open Scribbl Week</a></p>`]
      : []),
  ].join('\n');

  return { subject, text, html };
}
