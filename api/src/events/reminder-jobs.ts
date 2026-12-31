import type { PrismaService } from '../common/prisma/prisma.service';

export const JOB_PENDING = 'pending' as const;
export const JOB_CANCELLED = 'cancelled' as const;

type Db = Pick<PrismaService, 'reminderJob'>;
const KINDS = ['lead', 'start'] as const;
type Kind = (typeof KINDS)[number];

/** When each reminder should fire; null means there is no such reminder (0 min, or already past). */
export function plannedFireTimes(
  e: { startAt: Date; reminderMin: number },
  now: number = Date.now(),
): Record<Kind, Date | null> {
  const future = (d: Date) => (d.getTime() > now ? d : null);
  return {
    lead:
      e.reminderMin > 0
        ? future(new Date(e.startAt.getTime() - e.reminderMin * 60_000))
        : null,
    start: future(e.startAt),
  };
}

/**
 * Brings the two jobs in line with the event. Safe to call after any change:
 * - a job that does not exist yet is created;
 * - a job whose time moved, or that was cancelled, goes back to pending at the new time;
 * - a job whose time is unchanged is left alone (a sent one stays sent);
 * - a pending job that has no valid time any more is cancelled.
 */
export async function syncReminderJobs(
  db: Db,
  e: { id: string; startAt: Date; reminderMin: number },
  now: number = Date.now(),
): Promise<void> {
  const planned = plannedFireTimes(e, now);
  const existing = await db.reminderJob.findMany({
    where: { eventId: e.id },
    select: { kind: true, fireAt: true, status: true },
  });
  for (const kind of KINDS) {
    const want = planned[kind];
    const cur = existing.find((j) => j.kind === kind);
    if (want) {
      if (!cur) {
        await db.reminderJob.create({
          data: { eventId: e.id, kind, fireAt: want, status: JOB_PENDING },
        });
      } else if (
        cur.fireAt.getTime() !== want.getTime() ||
        cur.status === JOB_CANCELLED
      ) {
        await db.reminderJob.updateMany({
          where: { eventId: e.id, kind },
          data: { fireAt: want, status: JOB_PENDING, lockedAt: null },
        });
      }
    } else if (cur && cur.status === JOB_PENDING) {
      await db.reminderJob.updateMany({
        where: { eventId: e.id, kind, status: JOB_PENDING },
        data: { status: JOB_CANCELLED },
      });
    }
  }
}

/** Event deleted or trashed: stop every reminder that has not fired yet. */
export async function cancelReminderJobs(
  db: Db,
  eventId: string,
): Promise<void> {
  await db.reminderJob.updateMany({
    where: { eventId, status: JOB_PENDING },
    data: { status: JOB_CANCELLED },
  });
}
