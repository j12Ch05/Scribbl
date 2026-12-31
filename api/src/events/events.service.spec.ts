import { PrismaService } from '../common/prisma/prisma.service';
import type { CreateEventDto } from './event.dto';
import { EventsService } from './events.service';

const U1 = '00000000-0000-4000-8000-000000000001';
const U2 = '00000000-0000-4000-8000-000000000002';
const HOUR = 3_600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR);

type ERow = {
  id: string;
  userId: string;
  title: string;
  startAt: Date;
  endAt: Date;
  durationMin: number;
  timezone: string;
  reminderMin: number;
  location: string | null;
  description: string | null;
  color: string;
  maxSubscribers: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};
type EWhere = {
  id?: string;
  userId?: string;
  deletedAt?: null;
  startAt?: { lt: Date };
  endAt?: { gt: Date };
};
type CreateData = {
  userId: string;
  title: string;
  startAt: Date;
  durationMin: number;
  timezone: string;
  reminderMin?: number;
  location?: string | null;
  description?: string | null;
  color?: string;
  maxSubscribers?: number;
  tags?: { create: { tagId: number }[] };
};
type UpdateData = Partial<Omit<ERow, 'id' | 'userId'>>;
type EventTagRow = { eventId: string; tagId: number };
type JobRow = {
  eventId: string;
  kind: 'lead' | 'start';
  fireAt: Date;
  status: 'pending' | 'sent' | 'cancelled';
};

/** Builds a row the way the database trigger does: end = start + duration. */
const ev = (o: Partial<ERow> & { id: string }): ERow => {
  const startAt = o.startAt ?? at(2);
  const durationMin = o.durationMin ?? 60;
  return {
    userId: U1,
    title: 'Meeting',
    startAt,
    durationMin,
    endAt: new Date(startAt.getTime() + durationMin * 60_000),
    timezone: 'UTC',
    reminderMin: 60,
    location: null,
    description: null,
    color: '#6a00ff',
    maxSubscribers: 999,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    deletedAt: null,
    ...o,
  };
};

function setup(
  opts: { events?: ERow[]; timezone?: string | null; activeSubs?: number } = {},
) {
  const events: ERow[] = [...(opts.events ?? [])];
  let eventTags: EventTagRow[] = [];
  const tags = [
    {
      id: 1,
      name: 'Work',
      data: { color: '#1ba1e2', description: 'Professional' },
    },
    {
      id: 2,
      name: 'Personal',
      data: { color: '#60a917', description: 'Personal' },
    },
    {
      id: 3,
      name: 'Study',
      data: { color: '#fa6800', description: 'Courses' },
    },
  ];
  let seq = 0;
  const jobs: JobRow[] = [];

  const hit = (e: ERow, w: EWhere) =>
    (w.id === undefined || e.id === w.id) &&
    (w.userId === undefined || e.userId === w.userId) &&
    (w.deletedAt === undefined || e.deletedAt === w.deletedAt) &&
    (w.startAt === undefined || e.startAt.getTime() < w.startAt.lt.getTime()) &&
    (w.endAt === undefined || e.endAt.getTime() > w.endAt.gt.getTime());

  const withTags = (e: ERow) => ({
    ...e,
    tags: eventTags
      .filter((t) => t.eventId === e.id)
      .flatMap((t) => {
        const tag = tags.find((x) => x.id === t.tagId);
        return tag ? [{ tag }] : [];
      }),
  });

  const event = {
    findMany: ({ where }: { where: EWhere }) =>
      Promise.resolve(
        events
          .filter((e) => hit(e, where))
          .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
          .map(withTags),
      ),
    findFirst: ({ where }: { where: EWhere }) => {
      const e = events.find((x) => hit(x, where));
      return Promise.resolve(e ? withTags(e) : null);
    },
    findFirstOrThrow: ({ where }: { where: EWhere }) => {
      const e = events.find((x) => hit(x, where));
      return e
        ? Promise.resolve(withTags(e))
        : Promise.reject(new Error('not found'));
    },
    create: ({ data }: { data: CreateData }) => {
      seq += 1;
      const { tags: nested, ...rest } = data;
      const row = ev({ id: `e-${seq}`, ...rest });
      events.push(row);
      for (const t of nested?.create ?? [])
        eventTags.push({ eventId: row.id, tagId: t.tagId });
      return Promise.resolve(withTags(row));
    },
    updateMany: ({ where, data }: { where: EWhere; data: UpdateData }) => {
      const found = events.filter((e) => hit(e, where));
      for (const e of found) {
        Object.assign(e, data);
        e.endAt = new Date(e.startAt.getTime() + e.durationMin * 60_000); // the trigger
        e.updatedAt = new Date();
      }
      return Promise.resolve({ count: found.length });
    },
  };
  const tx = {
    event,
    userSettings: {
      findUnique: () =>
        Promise.resolve(
          opts.timezone === null ? null : { timezone: opts.timezone ?? 'UTC' },
        ),
    },
    eventSubscription: { count: () => Promise.resolve(opts.activeSubs ?? 0) },
    tag: {
      count: ({ where }: { where: { id: { in: number[] } } }) =>
        Promise.resolve(tags.filter((t) => where.id.in.includes(t.id)).length),
      findUnique: ({ where }: { where: { id: number } }) =>
        Promise.resolve(tags.find((t) => t.id === where.id) ?? null),
    },
    eventTag: {
      createMany: ({ data }: { data: EventTagRow[] }) => {
        for (const d of data) {
          if (
            !eventTags.some(
              (t) => t.eventId === d.eventId && t.tagId === d.tagId,
            )
          )
            eventTags.push(d);
        }
        return Promise.resolve({ count: data.length });
      },
      deleteMany: ({ where }: { where: EventTagRow }) => {
        const before = eventTags.length;
        eventTags = eventTags.filter(
          (t) => !(t.eventId === where.eventId && t.tagId === where.tagId),
        );
        return Promise.resolve({ count: before - eventTags.length });
      },
    },
    reminderJob: {
      findMany: ({ where }: { where: { eventId: string } }) =>
        Promise.resolve(jobs.filter((j) => j.eventId === where.eventId)),
      create: ({ data }: { data: JobRow }) => {
        jobs.push({ ...data });
        return Promise.resolve(data);
      },
      updateMany: ({
        where,
        data,
      }: {
        where: {
          eventId: string;
          kind?: JobRow['kind'];
          status?: JobRow['status'];
        };
        data: Partial<JobRow>;
      }) => {
        const hit = jobs.filter(
          (j) =>
            j.eventId === where.eventId &&
            (where.kind === undefined || j.kind === where.kind) &&
            (where.status === undefined || j.status === where.status),
        );
        for (const j of hit) Object.assign(j, data);
        return Promise.resolve({ count: hit.length });
      },
    },
  };
  const db = {
    ...tx,
    $transaction: <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx),
  };
  return {
    events,
    jobs,
    service: new EventsService(db as unknown as PrismaService),
  };
}

const body = (o: Partial<CreateEventDto> = {}): CreateEventDto => ({
  title: 'Team sync',
  startAt: at(2).toISOString(),
  durationMin: 90,
  ...o,
});
const code = (c: string) => ({ response: { code: c } });

describe('EventsService create', () => {
  it('stores the event with the computed end, the organizer role and no owner id', async () => {
    const { service } = setup();
    const e = await service.create(U1, body());
    expect(e).toMatchObject({
      title: 'Team sync',
      durationMin: 90,
      reminderMin: 60,
      color: '#6a00ff',
      maxSubscribers: 999,
      role: 'organizer',
      tags: [],
    });
    expect(e.endAt.getTime() - e.startAt.getTime()).toBe(90 * 60_000);
    expect(Object.keys(e)).not.toContain('userId');
  });

  it('takes the time zone from the settings, UTC without settings, and canonicalises an explicit one', async () => {
    const paris = setup({ timezone: 'Europe/Paris' });
    await expect(paris.service.create(U1, body())).resolves.toMatchObject({
      timezone: 'Europe/Paris',
    });
    const none = setup({ timezone: null });
    await expect(none.service.create(U1, body())).resolves.toMatchObject({
      timezone: 'UTC',
    });
    await expect(
      none.service.create(U1, body({ timezone: 'asia/tokyo' })),
    ).resolves.toMatchObject({ timezone: 'Asia/Tokyo' });
  });

  it('refuses a concluded event and accepts one in progress', async () => {
    const { service, events } = setup();
    await expect(
      service.create(
        U1,
        body({ startAt: at(-3).toISOString(), durationMin: 60 }),
      ),
    ).rejects.toMatchObject(code('EVENT_IN_PAST'));
    expect(events).toHaveLength(0);
    await expect(
      service.create(
        U1,
        body({ startAt: at(-0.5).toISOString(), durationMin: 60 }),
      ),
    ).resolves.toMatchObject({ role: 'organizer' });
  });

  it('attaches tags sorted A to Z, and refuses unknown tags without creating the event', async () => {
    const { service, events } = setup();
    const e = await service.create(U1, body({ tagIds: [1, 3, 2] }));
    expect(e.tags.map((t) => t.name)).toEqual(['Personal', 'Study', 'Work']);
    expect(e.tags[2]).toEqual({ id: 1, name: 'Work', color: '#1ba1e2' });
    await expect(
      service.create(U1, body({ tagIds: [1, 99] })),
    ).rejects.toMatchObject(code('TAG_NOT_FOUND'));
    expect(events).toHaveLength(1);
  });

  it('stores blank optional text as empty', async () => {
    const { service } = setup();
    await expect(
      service.create(U1, body({ location: '   ', description: '' })),
    ).resolves.toMatchObject({ location: null, description: null });
  });
});

describe('EventsService read', () => {
  it('lists my live events that overlap the range, earliest first', async () => {
    const { service } = setup({
      events: [
        ev({ id: 'later', startAt: at(30) }),
        ev({ id: 'soon', startAt: at(2) }),
        ev({ id: 'started-before', startAt: at(-30), durationMin: 60 * 40 }), // multi-day, still running
        ev({ id: 'after', startAt: at(200) }),
        ev({ id: 'trashed', startAt: at(3), deletedAt: new Date() }),
        ev({ id: 'theirs', startAt: at(4), userId: U2 }),
      ],
    });
    const list = await service.list(
      U1,
      at(0).toISOString(),
      at(48).toISOString(),
    );
    expect(list.map((e) => e.id)).toEqual(['started-before', 'soon', 'later']);
  });

  it('refuses bad ranges', async () => {
    const { service } = setup();
    const base = Date.now();
    const from = new Date(base).toISOString();

    await expect(
      service.list(U1, at(5).toISOString(), at(1).toISOString()),
    ).rejects.toMatchObject(code('INVALID_RANGE'));
    await expect(
      service.list(U1, 'nonsense', at(1).toISOString()),
    ).rejects.toMatchObject(code('INVALID_RANGE'));
    await expect(
      service.list(U1, from, new Date(base + 94 * 24 * HOUR).toISOString()),
    ).rejects.toMatchObject(code('RANGE_TOO_LARGE'));
    await expect(
      service.list(U1, from, new Date(base + 93 * 24 * HOUR).toISOString()),
    ).resolves.toEqual([]);
  });

  it('gets my event and answers 404 for strangers and the Trash', async () => {
    const { service } = setup({
      events: [
        ev({ id: 'mine' }),
        ev({ id: 'theirs', userId: U2 }),
        ev({ id: 'trashed', deletedAt: new Date() }),
      ],
    });
    await expect(service.get(U1, 'mine')).resolves.toMatchObject({
      id: 'mine',
    });
    await expect(service.get(U1, 'theirs')).rejects.toMatchObject(
      code('EVENT_NOT_FOUND'),
    );
    await expect(service.get(U1, 'trashed')).rejects.toMatchObject(
      code('EVENT_NOT_FOUND'),
    );
  });
});

describe('EventsService update', () => {
  it('changes only what was sent', async () => {
    const { service } = setup({
      events: [ev({ id: 'a', title: 'Old', location: 'Room 4' })],
    });
    const e = await service.update(U1, 'a', { title: 'New' });
    expect(e).toMatchObject({
      title: 'New',
      location: 'Room 4',
      durationMin: 60,
    });
  });

  it('recomputes the end when the start or the duration changes', async () => {
    const { service } = setup({ events: [ev({ id: 'a' })] });
    const e = await service.update(U1, 'a', {
      startAt: at(10).toISOString(),
      durationMin: 120,
    });
    expect(e.endAt.getTime() - e.startAt.getTime()).toBe(120 * 60_000);
  });

  it('clears the location with null and needs something to change', async () => {
    const { service } = setup({
      events: [ev({ id: 'a', location: 'Room 4' })],
    });
    await expect(
      service.update(U1, 'a', { location: null }),
    ).resolves.toMatchObject({ location: null });
    await expect(service.update(U1, 'a', {})).rejects.toMatchObject(
      code('NOTHING_TO_UPDATE'),
    );
  });

  it('refuses edits to a concluded event and moves into the past', async () => {
    const { service } = setup({
      events: [
        ev({ id: 'done', startAt: at(-5), durationMin: 60 }),
        ev({ id: 'live' }),
      ],
    });
    await expect(
      service.update(U1, 'done', { title: 'X' }),
    ).rejects.toMatchObject(code('EVENT_CONCLUDED'));
    await expect(
      service.update(U1, 'live', { startAt: at(-9).toISOString() }),
    ).rejects.toMatchObject(code('EVENT_IN_PAST'));
    await expect(
      service.update(U1, 'live', { title: 'X' }),
    ).resolves.toMatchObject({ title: 'X' });
  });

  it('answers 404 to strangers', async () => {
    const { service } = setup({ events: [ev({ id: 'theirs', userId: U2 })] });
    await expect(
      service.update(U1, 'theirs', { title: 'X' }),
    ).rejects.toMatchObject(code('EVENT_NOT_FOUND'));
  });

  it('refuses a capacity below the number of subscribers', async () => {
    const { service } = setup({ events: [ev({ id: 'a' })], activeSubs: 5 });
    await expect(
      service.update(U1, 'a', { maxSubscribers: 4 }),
    ).rejects.toMatchObject(code('MAX_BELOW_SUBSCRIBERS'));
    await expect(
      service.update(U1, 'a', { maxSubscribers: 5 }),
    ).resolves.toMatchObject({ maxSubscribers: 5 });
  });
});

describe('EventsService delete', () => {
  it("soft-deletes, hides the event and cannot delete twice or delete a stranger's", async () => {
    const { service, events } = setup({
      events: [ev({ id: 'a' }), ev({ id: 'theirs', userId: U2 })],
    });
    await service.remove(U1, 'a');
    expect(events[0].deletedAt).toBeInstanceOf(Date);
    await expect(service.get(U1, 'a')).rejects.toMatchObject(
      code('EVENT_NOT_FOUND'),
    );
    await expect(service.remove(U1, 'a')).rejects.toMatchObject(
      code('EVENT_NOT_FOUND'),
    );
    await expect(service.remove(U1, 'theirs')).rejects.toMatchObject(
      code('EVENT_NOT_FOUND'),
    );
    expect(events[1].deletedAt).toBeNull();
  });

  it('lets a concluded event be deleted', async () => {
    const { service } = setup({
      events: [ev({ id: 'done', startAt: at(-5), durationMin: 60 })],
    });
    await expect(service.remove(U1, 'done')).resolves.toBeUndefined();
  });
});

describe('EventsService tags', () => {
  it('adds a tag once even when asked twice, and removes it', async () => {
    const { service } = setup({ events: [ev({ id: 'a' })] });
    await service.addTag(U1, 'a', 3);
    const twice = await service.addTag(U1, 'a', 3);
    expect(twice.tags.map((t) => t.name)).toEqual(['Study']);
    const two = await service.addTag(U1, 'a', 1);
    expect(two.tags.map((t) => t.name)).toEqual(['Study', 'Work']);
    const removed = await service.removeTag(U1, 'a', 3);
    expect(removed.tags.map((t) => t.name)).toEqual(['Work']);
  });

  it('refuses unknown or out-of-range tags, strangers and concluded events', async () => {
    const { service } = setup({
      events: [
        ev({ id: 'a' }),
        ev({ id: 'theirs', userId: U2 }),
        ev({ id: 'done', startAt: at(-5), durationMin: 60 }),
      ],
    });
    await expect(service.addTag(U1, 'a', 99)).rejects.toMatchObject(
      code('TAG_NOT_FOUND'),
    );
    await expect(service.addTag(U1, 'a', 99_999_999_999)).rejects.toMatchObject(
      code('TAG_NOT_FOUND'),
    );
    await expect(service.addTag(U1, 'a', 0)).rejects.toMatchObject(
      code('TAG_NOT_FOUND'),
    );
    await expect(service.addTag(U1, 'theirs', 1)).rejects.toMatchObject(
      code('EVENT_NOT_FOUND'),
    );
    await expect(service.addTag(U1, 'done', 1)).rejects.toMatchObject(
      code('EVENT_CONCLUDED'),
    );
    await expect(service.removeTag(U1, 'done', 1)).rejects.toMatchObject(
      code('EVENT_CONCLUDED'),
    );
  });
  describe('EventsService reminder jobs', () => {
    const job = (jobs: JobRow[], kind: JobRow['kind']) =>
      jobs.find((j) => j.kind === kind);

    it('creates a lead and a start job with the event', async () => {
      const { service, jobs } = setup();
      const e = await service.create(
        U1,
        body({ startAt: at(3).toISOString(), reminderMin: 60 }),
      );
      expect(jobs).toHaveLength(2);
      expect(job(jobs, 'lead')?.fireAt.getTime()).toBe(
        e.startAt.getTime() - 60 * 60_000,
      );
      expect(job(jobs, 'start')?.fireAt.getTime()).toBe(e.startAt.getTime());
      expect(
        jobs.every((j) => j.status === 'pending' && j.eventId === e.id),
      ).toBe(true);
    });

    it('makes no lead job for 0 minutes and no jobs for an event already in progress', async () => {
      const zero = setup();
      await zero.service.create(
        U1,
        body({ startAt: at(3).toISOString(), reminderMin: 0 }),
      );
      expect(zero.jobs.map((j) => j.kind)).toEqual(['start']);
      const running = setup();
      await running.service.create(
        U1,
        body({ startAt: at(-0.5).toISOString(), durationMin: 60 }),
      );
      expect(running.jobs).toHaveLength(0);
    });

    it('moves both jobs when the start moves, and leaves them when only the title changes', async () => {
      const { service, jobs } = setup();
      const e = await service.create(
        U1,
        body({ startAt: at(5).toISOString(), reminderMin: 30 }),
      );
      for (const j of jobs) if (j.kind === 'lead') j.status = 'sent';
      await service.update(U1, e.id, { title: 'Renamed' });
      expect(job(jobs, 'lead')?.status).toBe('sent');
      const moved = at(10);
      await service.update(U1, e.id, { startAt: moved.toISOString() });
      expect(jobs).toHaveLength(2);
      expect(job(jobs, 'lead')).toMatchObject({ status: 'pending' });
      expect(job(jobs, 'lead')?.fireAt.getTime()).toBe(
        moved.getTime() - 30 * 60_000,
      );
      expect(job(jobs, 'start')?.fireAt.getTime()).toBe(moved.getTime());
    });

    it('cancels the lead job at 0 minutes and brings it back with a new value', async () => {
      const { service, jobs } = setup();
      const e = await service.create(
        U1,
        body({ startAt: at(5).toISOString(), reminderMin: 30 }),
      );
      await service.update(U1, e.id, { reminderMin: 0 });
      expect(job(jobs, 'lead')?.status).toBe('cancelled');
      expect(job(jobs, 'start')?.status).toBe('pending');
      await service.update(U1, e.id, { reminderMin: 45 });
      expect(job(jobs, 'lead')).toMatchObject({ status: 'pending' });
    });

    it('cancels the pending jobs when the event is deleted', async () => {
      const { service, jobs } = setup();
      const e = await service.create(
        U1,
        body({ startAt: at(5).toISOString() }),
      );
      await service.remove(U1, e.id);
      expect(jobs.every((j) => j.status === 'cancelled')).toBe(true);
    });
  });
});
