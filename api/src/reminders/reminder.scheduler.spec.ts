import type { ConfigService } from '@nestjs/config';
import { ReminderScheduler } from './reminder.scheduler';
import { ReminderStore } from './reminder-types';
import type {
  Candidate,
  DueJob,
  EventInfo,
  OutboxRow,
  ReminderTx,
} from './reminder-types';

const NOW = new Date('2027-01-10T12:00:00Z');
const MIN = 60_000;
const U1 = 'u-org';
const U2 = 'u-sub1';
const U3 = 'u-sub2';

type JobState = DueJob & {
  status: 'pending' | 'done' | 'cancelled';
  lockedAt: Date | null;
};

class FakeStore extends ReminderStore {
  outbox = new Map<string, OutboxRow>();
  failEnqueue = false;

  constructor(
    public jobs: JobState[],
    private readonly events: Map<string, EventInfo>,
    private readonly candidates: Candidate[],
  ) {
    super();
  }

  async withNextDueJob(
    fn: (job: DueJob, tx: ReminderTx) => Promise<void>,
  ): Promise<boolean> {
    const job = this.jobs.find(
      (j) =>
        j.status === 'pending' &&
        j.fireAt.getTime() <= NOW.getTime() &&
        j.lockedAt === null,
    );
    if (!job) return false;
    const added: OutboxRow[] = [];
    const out: { status: 'done' | 'cancelled' | null } = { status: null };
    const tx: ReminderTx = {
      loadEvent: (id) => Promise.resolve(this.events.get(id) ?? null),
      loadCandidates: () => Promise.resolve(this.candidates),
      enqueue: (rows) => {
        if (this.failEnqueue) return Promise.reject(new Error('db down'));
        added.push(...rows);
        return Promise.resolve(rows.length);
      },
      finish: (_id, status) => {
        out.status = status;
        return Promise.resolve();
      },
    };
    await fn(
      { id: job.id, eventId: job.eventId, kind: job.kind, fireAt: job.fireAt },
      tx,
    );
    // commit: only reached when fn did not throw; a duplicate key is skipped like in the database
    for (const r of added)
      if (!this.outbox.has(r.idempotencyKey))
        this.outbox.set(r.idempotencyKey, r);
    if (out.status) job.status = out.status;
    return true;
  }

  markRetryLater(id: string): Promise<void> {
    const j = this.jobs.find((x) => x.id === id);
    if (j) j.lockedAt = NOW;
    return Promise.resolve();
  }
}

class BrokenStore extends ReminderStore {
  withNextDueJob(): Promise<boolean> {
    return Promise.reject(new Error('db down'));
  }
  markRetryLater(): Promise<void> {
    return Promise.resolve();
  }
}

const ev = (o: Partial<EventInfo> = {}): EventInfo => ({
  id: 'e1',
  organizerId: U1,
  title: 'Team sync',
  startAt: new Date(NOW.getTime() + 60 * MIN),
  endAt: new Date(NOW.getTime() + 120 * MIN),
  durationMin: 60,
  reminderMin: 60,
  timeZone: 'UTC',
  location: 'Room 4',
  trashed: false,
  ...o,
});
const cand = (userId: string, o: Partial<Candidate> = {}): Candidate => ({
  userId,
  email: `${userId}@example.com`,
  verified: true,
  timeZone: null,
  ...o,
});
const job = (o: Partial<JobState> = {}): JobState => ({
  id: 'j1',
  eventId: 'e1',
  kind: 'lead',
  fireAt: new Date(NOW.getTime() - 5_000),
  status: 'pending',
  lockedAt: null,
  ...o,
});
const make = (store: ReminderStore) =>
  new ReminderScheduler(store, {
    get: () => 'https://app.example/',
  } as unknown as ConfigService);
const setup = (jobs: JobState[], event: EventInfo | null, cands: Candidate[]) =>
  new FakeStore(jobs, new Map(event ? [[event.id, event]] : []), cands);
const epoch = Math.floor((NOW.getTime() - 5_000) / 1000);

describe('ReminderScheduler', () => {
  it('queues one mail per verified recipient and finishes the job', async () => {
    const store = setup([job()], ev(), [
      cand(U1),
      cand(U2),
      cand(U3, { verified: false }),
    ]);
    expect(await make(store).tick(NOW)).toBe(1);
    expect([...store.outbox.keys()].sort()).toEqual(
      [
        `reminder:e1:lead:${epoch}:${U1}`,
        `reminder:e1:lead:${epoch}:${U2}`,
      ].sort(),
    );
    expect(store.jobs[0].status).toBe('done');
    expect(
      store.outbox.get(`reminder:e1:lead:${epoch}:${U1}`)?.payload,
    ).toMatchObject({
      kind: 'lead',
      title: 'Team sync',
      location: 'Room 4',
      leadMin: 60,
      timeZone: 'UTC',
      appUrl: 'https://app.example',
    });
  });

  it("writes the time in each recipient's zone, falling back to the event zone then UTC", async () => {
    const store = setup([job()], ev(), [
      cand(U1),
      cand(U2, { timeZone: 'Asia/Tokyo' }),
      cand(U3, { timeZone: 'Mars/Base' }),
    ]);
    await make(store).tick(NOW);
    const at = (u: string) =>
      store.outbox.get(`reminder:e1:lead:${epoch}:${u}`)?.payload;
    expect(at(U1)?.whenText).toContain('13:00');
    expect(at(U2)?.whenText).toContain('22:00');
    expect(at(U2)?.timeZone).toBe('Asia/Tokyo');
    expect(at(U3)?.whenText).toContain('13:00');
  });

  it('sends the start reminder with no lead time', async () => {
    const store = setup(
      [job({ kind: 'start' })],
      ev({ startAt: new Date(NOW.getTime() - 5 * MIN) }),
      [cand(U1)],
    );
    await make(store).tick(NOW);
    const row = [...store.outbox.values()][0];
    expect(row.payload).toMatchObject({ kind: 'start', leadMin: null });
  });

  it('skips jobs that are too late, for a trashed event, or for a missing event', async () => {
    const late = setup(
      [job()],
      ev({ startAt: new Date(NOW.getTime() - MIN) }),
      [cand(U1)],
    );
    await make(late).tick(NOW);
    expect(late.jobs[0].status).toBe('cancelled');
    expect(late.outbox.size).toBe(0);

    const ended = setup(
      [job({ kind: 'start' })],
      ev({
        startAt: new Date(NOW.getTime() - 120 * MIN),
        endAt: new Date(NOW.getTime() - MIN),
      }),
      [cand(U1)],
    );
    await make(ended).tick(NOW);
    expect(ended.jobs[0].status).toBe('cancelled');
    expect(ended.outbox.size).toBe(0);

    const trashed = setup([job()], ev({ trashed: true }), [cand(U1)]);
    await make(trashed).tick(NOW);
    expect(trashed.jobs[0].status).toBe('cancelled');

    const missing = setup([job()], null, [cand(U1)]);
    await make(missing).tick(NOW);
    expect(missing.jobs[0].status).toBe('cancelled');
  });

  it('leaves jobs that are not due yet', async () => {
    const store = setup(
      [job({ fireAt: new Date(NOW.getTime() + MIN) })],
      ev(),
      [cand(U1)],
    );
    expect(await make(store).tick(NOW)).toBe(0);
    expect(store.jobs[0].status).toBe('pending');
  });

  it('handles the lead and the start job of one event in one tick', async () => {
    const store = setup(
      [
        job(),
        job({
          id: 'j2',
          kind: 'start',
          fireAt: new Date(NOW.getTime() - 1_000),
        }),
      ],
      ev({ startAt: new Date(NOW.getTime() + 5 * MIN) }),
      [cand(U1), cand(U2)],
    );
    // the start job is too early to be cancelled (event not over) and is sent
    expect(await make(store).tick(NOW)).toBe(2);
    expect(store.outbox.size).toBe(4);
  });

  it('rolls back and retries later when something fails', async () => {
    const store = setup([job()], ev(), [cand(U1)]);
    store.failEnqueue = true;
    expect(await make(store).tick(NOW)).toBe(0);
    expect(store.jobs[0].status).toBe('pending');
    expect(store.jobs[0].lockedAt).not.toBeNull();
    expect(store.outbox.size).toBe(0);
    store.failEnqueue = false;
    expect(await make(store).tick(NOW)).toBe(0); // still waiting, no hot loop
  });

  it('never queues the same reminder twice when a job runs again', async () => {
    const store = setup([job()], ev(), [cand(U1), cand(U2)]);
    await make(store).tick(NOW);
    store.jobs[0].status = 'pending';
    await make(store).tick(NOW);
    expect(store.outbox.size).toBe(2);
    expect(store.jobs[0].status).toBe('done');
  });

  it('does not throw when the database is unreachable', async () => {
    await expect(make(new BrokenStore()).tick(NOW)).resolves.toBe(0);
    await expect(make(new BrokenStore()).run(NOW)).resolves.toBe(0);
  });
});
