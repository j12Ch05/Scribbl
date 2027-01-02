import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEventDto, ListEventsQuery, UpdateEventDto } from './event.dto';

const ok = async (cls: new () => object, body: object) =>
  (await validate(plainToInstance(cls, body))).length === 0;

const base = {
  title: 'Team sync',
  startAt: '2027-01-05T09:00:00Z',
  durationMin: 90,
};

describe('CreateEventDto', () => {
  it('accepts a minimal event and a full one', async () => {
    expect(await ok(CreateEventDto, base)).toBe(true);
    expect(
      await ok(CreateEventDto, {
        ...base,
        startAt: '2027-01-05T09:00:00+01:00',
        timezone: 'Europe/Paris',
        reminderMin: 0,
        location: 'Room 4',
        description: 'Agenda',
        color: '#1ba1e2',
        maxSubscribers: 999,
        tagIds: [1, 2, 3],
      }),
    ).toBe(true);
  });

  it('trims the title and refuses blank or multi-line titles', async () => {
    const dto = plainToInstance(CreateEventDto, { ...base, title: '  Hi  ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.title).toBe('Hi');
    expect(await ok(CreateEventDto, { ...base, title: '' })).toBe(false);
    expect(await ok(CreateEventDto, { ...base, title: 'a\nb' })).toBe(false);
    expect(await ok(CreateEventDto, { ...base, title: 'a'.repeat(151) })).toBe(
      false,
    );
  });

  it('requires a start with a zone designator', async () => {
    expect(
      await ok(CreateEventDto, { ...base, startAt: '2027-01-05T09:00:00' }),
    ).toBe(false);
    expect(await ok(CreateEventDto, { ...base, startAt: '2027-01-05' })).toBe(
      false,
    );
    expect(await ok(CreateEventDto, { ...base, startAt: 'tomorrow' })).toBe(
      false,
    );
  });

  it('limits the duration to 1 to 43200 minutes', async () => {
    expect(await ok(CreateEventDto, { ...base, durationMin: 0 })).toBe(false);
    expect(await ok(CreateEventDto, { ...base, durationMin: 43200 })).toBe(
      true,
    );
    expect(await ok(CreateEventDto, { ...base, durationMin: 43201 })).toBe(
      false,
    );
    expect(await ok(CreateEventDto, { ...base, durationMin: 1.5 })).toBe(false);
  });

  it('checks timezone, colour, reminder and capacity', async () => {
    expect(await ok(CreateEventDto, { ...base, timezone: 'Mars/Base' })).toBe(
      false,
    );
    expect(await ok(CreateEventDto, { ...base, timezone: '+01:00' })).toBe(
      false,
    );
    expect(await ok(CreateEventDto, { ...base, color: 'red' })).toBe(false);
    expect(await ok(CreateEventDto, { ...base, reminderMin: -1 })).toBe(false);
    expect(await ok(CreateEventDto, { ...base, reminderMin: 10081 })).toBe(
      false,
    );
    expect(await ok(CreateEventDto, { ...base, maxSubscribers: 0 })).toBe(
      false,
    );
    expect(await ok(CreateEventDto, { ...base, maxSubscribers: 1000 })).toBe(
      false,
    );
  });

  it('checks the tag ids', async () => {
    expect(await ok(CreateEventDto, { ...base, tagIds: [1, 1] })).toBe(false);
    expect(await ok(CreateEventDto, { ...base, tagIds: [0] })).toBe(false);
    expect(await ok(CreateEventDto, { ...base, tagIds: ['a'] })).toBe(false);
    expect(
      await ok(CreateEventDto, {
        ...base,
        tagIds: Array.from({ length: 13 }, (_, i) => i + 1),
      }),
    ).toBe(false);
  });
});

describe('UpdateEventDto', () => {
  it('accepts any subset and null to clear location and description', async () => {
    expect(await ok(UpdateEventDto, {})).toBe(true);
    expect(await ok(UpdateEventDto, { title: 'New' })).toBe(true);
    expect(
      await ok(UpdateEventDto, { location: null, description: null }),
    ).toBe(true);
  });

  it('applies the same rules as create', async () => {
    expect(await ok(UpdateEventDto, { title: '' })).toBe(false);
    expect(await ok(UpdateEventDto, { startAt: '2027-01-05T09:00:00' })).toBe(
      false,
    );
    expect(await ok(UpdateEventDto, { durationMin: 43201 })).toBe(false);
    expect(await ok(UpdateEventDto, { timezone: 'nope' })).toBe(false);
  });
});

describe('ListEventsQuery', () => {
  it('needs both dates with a zone designator', async () => {
    expect(
      await ok(ListEventsQuery, {
        from: '2027-01-01T00:00:00Z',
        to: '2027-02-01T00:00:00Z',
      }),
    ).toBe(true);
    expect(await ok(ListEventsQuery, { from: '2027-01-01T00:00:00Z' })).toBe(
      false,
    );
    expect(
      await ok(ListEventsQuery, { from: '2027-01-01', to: '2027-02-01' }),
    ).toBe(false);
  });
});
