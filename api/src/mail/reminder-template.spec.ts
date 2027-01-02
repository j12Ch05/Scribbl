import {
  humanMinutes,
  isReminderPayload,
  renderReminder,
} from './reminder-template';
import type { ReminderPayload } from './reminder-template';

const base: ReminderPayload = {
  kind: 'lead',
  eventId: 'e1',
  title: 'Team sync',
  whenText: 'Friday 1 January 2027 at 14:30',
  timeZone: 'Europe/Paris',
  durationMin: 90,
  location: 'Room 4',
  leadMin: 60,
  appUrl: 'https://app.example',
};

describe('humanMinutes', () => {
  it('writes minutes, hours and days', () => {
    expect(humanMinutes(1)).toBe('1 minute');
    expect(humanMinutes(45)).toBe('45 minutes');
    expect(humanMinutes(60)).toBe('1 hour');
    expect(humanMinutes(90)).toBe('1 hour 30 minutes');
    expect(humanMinutes(1440)).toBe('1 day');
    expect(humanMinutes(10080)).toBe('7 days');
    expect(humanMinutes(1500)).toBe(
      '25 hours 0 minutes'.replace(' 0 minutes', ''),
    );
  });
});

describe('renderReminder', () => {
  it('renders the lead reminder', () => {
    const m = renderReminder(base);
    expect(m.subject).toBe('Reminder: "Team sync" starts in 1 hour');
    expect(m.text).toContain('Friday 1 January 2027 at 14:30 (Europe/Paris)');
    expect(m.text).toContain('Where: Room 4');
    expect(m.text).toContain('Duration: 1 hour 30 minutes');
    expect(m.text).toContain('https://app.example');
    expect(m.html).toContain('<a href="https://app.example">');
  });

  it('renders the start reminder and leaves out a missing location', () => {
    const m = renderReminder({
      ...base,
      kind: 'start',
      leadMin: null,
      location: null,
    });
    expect(m.subject).toBe('"Team sync" is starting now');
    expect(m.text).not.toContain('Where:');
  });

  it('escapes the title in html and keeps the subject on one line', () => {
    const m = renderReminder({ ...base, title: '<b>"x" & y</b>' });
    expect(m.html).toContain('&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;');
    expect(m.html).not.toContain('<b>');
    const evil = renderReminder({
      ...base,
      title: 'a\r\nBcc: evil@example.com',
    });
    expect(evil.subject).not.toMatch(/[\r\n]/);
  });
});

describe('isReminderPayload', () => {
  it('accepts a full payload and refuses the rest', () => {
    expect(isReminderPayload(base)).toBe(true);
    expect(isReminderPayload({ ...base, location: null, leadMin: null })).toBe(
      true,
    );
    expect(isReminderPayload({ ...base, kind: 'x' })).toBe(false);
    expect(isReminderPayload({ ...base, title: 5 })).toBe(false);
    expect(isReminderPayload(null)).toBe(false);
    expect(isReminderPayload('text')).toBe(false);
  });
});
