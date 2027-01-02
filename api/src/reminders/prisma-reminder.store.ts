import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { ReminderStore } from './reminder-types';
import type {
  Candidate,
  DueJob,
  EventInfo,
  OutboxRow,
  ReminderTx,
} from './reminder-types';

type Db = Pick<
  PrismaService,
  | 'event'
  | 'eventSubscription'
  | 'user'
  | 'userSettings'
  | 'emailOutbox'
  | 'reminderJob'
>;

class PrismaReminderTx implements ReminderTx {
  constructor(private readonly db: Db) {}

  async loadEvent(eventId: string): Promise<EventInfo | null> {
    const e = await this.db.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        userId: true,
        title: true,
        startAt: true,
        endAt: true,
        durationMin: true,
        reminderMin: true,
        timezone: true,
        location: true,
        deletedAt: true,
      },
    });
    if (!e) return null;
    return {
      id: e.id,
      organizerId: e.userId,
      title: e.title,
      startAt: e.startAt,
      endAt: e.endAt,
      durationMin: e.durationMin,
      reminderMin: e.reminderMin,
      timeZone: e.timezone,
      location: e.location,
      trashed: e.deletedAt !== null,
    };
  }

  /** The organizer plus every active subscriber, once each. */
  async loadCandidates(
    eventId: string,
    organizerId: string,
  ): Promise<Candidate[]> {
    const subs = await this.db.eventSubscription.findMany({
      where: { eventId, unsubscribedAt: null },
      select: { userId: true },
    });
    const ids = [...new Set([organizerId, ...subs.map((s) => s.userId)])];
    const users = await this.db.user.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, email: true, emailVerifiedAt: true },
    });
    const settings = await this.db.userSettings.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, timezone: true },
    });
    const zones = new Map(settings.map((s) => [s.userId, s.timezone]));
    return users.map((u) => ({
      userId: u.id,
      email: u.email,
      verified: u.emailVerifiedAt !== null,
      timeZone: zones.get(u.id) ?? null,
    }));
  }

  /** A duplicate idempotency key is skipped, so a re-run can never send twice. */
  async enqueue(rows: OutboxRow[]): Promise<number> {
    const res = await this.db.emailOutbox.createMany({
      data: rows.map((r) => ({
        idempotencyKey: r.idempotencyKey,
        userId: r.userId,
        toEmail: r.toEmail,
        purpose: 'reminder' as const,
        type: 'reminder',
        priority: 5,
        payload: r.payload,
      })),
      skipDuplicates: true,
    });
    return res.count;
  }

  async finish(jobId: string, status: 'done' | 'cancelled'): Promise<void> {
    await this.db.reminderJob.updateMany({
      where: { id: jobId, status: 'pending' },
      data: { status },
    });
  }
}

@Injectable()
export class PrismaReminderStore extends ReminderStore {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  withNextDueJob(
    fn: (job: DueJob, tx: ReminderTx) => Promise<void>,
  ): Promise<boolean> {
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          { id: string; eventId: string; kind: string; fireAt: Date }[]
        >`
          SELECT rj_id AS "id", ev_id AS "eventId", rj_kind::text AS "kind", rj_fire_at AS "fireAt"
          FROM reminder_jobs
          WHERE rj_status = 'pending'
            AND rj_fire_at <= now()
            AND (rj_locked_at IS NULL OR rj_locked_at < now() - interval '5 minutes')
          ORDER BY rj_fire_at
          LIMIT 1
          FOR UPDATE SKIP LOCKED`;
        const row = rows[0];
        if (!row) return false;
        const job: DueJob = {
          id: row.id,
          eventId: row.eventId,
          kind: row.kind === 'lead' ? 'lead' : 'start',
          fireAt: row.fireAt,
        };
        await fn(job, new PrismaReminderTx(tx));
        return true;
      },
      { timeout: 20_000 },
    );
  }

  async markRetryLater(jobId: string): Promise<void> {
    await this.prisma.reminderJob.updateMany({
      where: { id: jobId, status: 'pending' },
      data: { lockedAt: new Date() },
    });
  }
}
