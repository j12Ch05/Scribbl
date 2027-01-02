import { render } from './templates';

const payload = {
  kind: 'lead',
  eventId: 'e1',
  title: 'Team <sync>',
  whenText: 'Friday 1 January 2027 at 14:30',
  timeZone: 'UTC',
  durationMin: 60,
  location: null,
  leadMin: 60,
  appUrl: 'https://app.example',
};

describe('render reminder', () => {
  it('renders the reminder inside the standard layout and escapes the title', () => {
    const r = render('reminder', payload);
    expect(r?.subject).toBe('Reminder: "Team <sync>" starts in 1 hour');
    expect(r?.html).toContain('<!doctype html>');
    expect(r?.html).toContain('Team &lt;sync&gt;');
    expect(r?.text).toContain('Friday 1 January 2027 at 14:30 (UTC)');
  });

  it('drops a link that is not http(s)', () => {
    const r = render('reminder', { ...payload, appUrl: 'javascript:alert(1)' });
    expect(r?.html).not.toContain('javascript:');
    expect(r?.text).not.toContain('Open Scribbl Week');
  });

  it('refuses a broken payload', () => {
    expect(render('reminder', { kind: 'lead' })).toBeNull();
  });
});
