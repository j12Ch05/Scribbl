import type { PrismaService } from '../common/prisma/prisma.service';
import {
  cancelReminderJobs,
  plannedFireTimes,
  syncReminderJobs,
} from './reminder-jobs';

type Job = {
  eventId: string;
  kind: 'lead' | 'start';
  fireAt: Date;
  status: 'pending' | 'sent' | 'cancelled';
};
const NOW = Date.parse('2027-01-10T12:00:00Z');
const MIN = 60_000;
const start = new Date(NOW + 120 * MIN); // 2 hours ahead
const ev = { id: 'e1', startAt: start, reminderMin: 60 };

function fake(jobs: Job[] = []) {
  const db = {
    reminderJob: {
      findMany: ({ where }: { where: { eventId: string } }) =>
        Promise.resolve(jobs.filter((j) => j.eventId === where.eventId)),
      create: ({ data }: { data: Job }) => {
        jobs.push({ ...data });
        return Promise.resolve(data);
      },
      updateMany: ({
        where,
        data,
      }: {
        where: { eventId: string; kind?: Job['kind']; status?: Job['status'] };
        data: Partial<Job>;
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
  return { jobs, db: db as unknown as Pick<PrismaService, 'reminderJob'> };
}

describe('plannedFireTimes', () => {
  it('plans the lead before the start and the start at the start', () => {
    const p = plannedFireTimes(ev, NOW);
    expect(p.lead?.getTime()).toBe(start.getTime() - 60 * MIN);
    expect(p.start?.getTime()).toBe(start.getTime());
  });
  it('has no lead for 0 minutes, and nothing is planned in the past', () => {
    expect(plannedFireTimes({ ...ev, reminderMin: 0 }, NOW).lead).toBeNull();
    expect(plannedFireTimes({ ...ev, reminderMin: 180 }, NOW).lead).toBeNull();
    expect(
      plannedFireTimes({ startAt: new Date(NOW - MIN), reminderMin: 10 }, NOW),
    ).toEqual({ lead: null, start: null });
  });
});

describe('syncReminderJobs', () => {
  it('creates both jobs once and does nothing on a second call', async () => {
    const { jobs, db } = fake();
    await syncReminderJobs(db, ev, NOW);
    await syncReminderJobs(db, ev, NOW);
    expect(jobs).toHaveLength(2);
    expect(jobs.every((j) => j.status === 'pending')).toBe(true);
  });

  it('keeps a sent job while its time is unchanged and re-arms it when the time moves', async () => {
    const { jobs, db } = fake();
    await syncReminderJobs(db, ev, NOW);
    for (const j of jobs) j.status = 'sent';
    await syncReminderJobs(db, ev, NOW);
    expect(jobs.every((j) => j.status === 'sent')).toBe(true);
    await syncReminderJobs(
      db,
      { ...ev, startAt: new Date(start.getTime() + 60 * MIN) },
      NOW,
    );
    expect(jobs.every((j) => j.status === 'pending')).toBe(true);
  });

  it('cancels a pending job that has no valid time and revives a cancelled one', async () => {
    const { jobs, db } = fake();
    await syncReminderJobs(db, ev, NOW);
    await syncReminderJobs(db, { ...ev, reminderMin: 0 }, NOW);
    expect(jobs.find((j) => j.kind === 'lead')?.status).toBe('cancelled');
    await syncReminderJobs(db, ev, NOW);
    expect(jobs.find((j) => j.kind === 'lead')?.status).toBe('pending');
  });

  it('does not touch a sent job that can no longer be scheduled', async () => {
    const { jobs, db } = fake();
    await syncReminderJobs(db, ev, NOW);
    for (const j of jobs) j.status = 'sent';
    await syncReminderJobs(db, { ...ev, reminderMin: 0 }, NOW);
    expect(jobs.find((j) => j.kind === 'lead')?.status).toBe('sent');
  });
});

describe('cancelReminderJobs', () => {
  it('cancels pending jobs and leaves sent ones', async () => {
    const { jobs, db } = fake();
    await syncReminderJobs(db, ev, NOW);
    for (const j of jobs) if (j.kind === 'lead') j.status = 'sent';
    await cancelReminderJobs(db, 'e1');
    expect(jobs.find((j) => j.kind === 'lead')?.status).toBe('sent');
    expect(jobs.find((j) => j.kind === 'start')?.status).toBe('cancelled');
  });
});
