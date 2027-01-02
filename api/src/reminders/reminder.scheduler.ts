import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { formatWhen, resolveTimeZone } from './reminder-format';
import { ReminderStore } from './reminder-types';
import type {
  DueJob,
  EventInfo,
  OutboxRow,
  ReminderTx,
} from './reminder-types';

export const TICK_MS = 30_000;
export const MAX_JOBS_PER_TICK = 200;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

@Injectable()
export class ReminderScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ReminderScheduler.name);
  private timers: NodeJS.Timeout[] = [];
  private running = false;
  private readonly appUrl: string;

  constructor(
    private readonly store: ReminderStore,
    config: ConfigService,
  ) {
    this.appUrl = (config.get<string>('PUBLIC_BASE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
  }

  onModuleInit(): void {
    const every = setInterval(() => void this.run(), TICK_MS);
    const first = setTimeout(() => void this.run(), 5_000);
    every.unref();
    first.unref();
    this.timers = [every, first];
    this.log.log(`Reminder scheduler started (every ${TICK_MS / 1000} s)`);
  }

  onModuleDestroy(): void {
    for (const t of this.timers) clearTimeout(t);
  }

  /** One timer firing: never overlaps itself and never throws. */
  async run(now: Date = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.tick(now);
    } catch (e) {
      this.log.error(`tick failed: ${errMsg(e)}`);
      return 0;
    } finally {
      this.running = false;
    }
  }

  /** Handles every due job, oldest first. Returns how many were handled. */
  async tick(now: Date): Promise<number> {
    let handled = 0;
    for (let i = 0; i < MAX_JOBS_PER_TICK; i++) {
      const current: { id: string | null } = { id: null };
      try {
        const found = await this.store.withNextDueJob(async (job, tx) => {
          current.id = job.id;
          await this.handle(job, tx, now);
        });
        if (!found) break;
        handled += 1;
      } catch (e) {
        this.log.error(
          `reminder job=${current.id ?? 'none'} failed: ${errMsg(e)}`,
        );
        if (current.id === null) break; // could not even take a job
        try {
          await this.store.markRetryLater(current.id);
        } catch {
          break;
        }
      }
    }
    return handled;
  }

  private tooLate(job: DueJob, ev: EventInfo, now: Date): boolean {
    return job.kind === 'lead'
      ? now.getTime() >= ev.startAt.getTime()
      : now.getTime() > ev.endAt.getTime();
  }

  private async handle(job: DueJob, tx: ReminderTx, now: Date): Promise<void> {
    const ev = await tx.loadEvent(job.eventId);
    if (!ev || ev.trashed || this.tooLate(job, ev, now)) {
      await tx.finish(job.id, 'cancelled');
      this.log.log(`reminder job=${job.id} kind=${job.kind} skipped`);
      return;
    }
    const epoch = Math.floor(job.fireAt.getTime() / 1000);
    const rows = (await tx.loadCandidates(ev.id, ev.organizerId))
      .filter((c) => c.verified)
      .map((c): OutboxRow => {
        const timeZone = resolveTimeZone(c.timeZone, ev.timeZone);
        return {
          idempotencyKey: `reminder:${ev.id}:${job.kind}:${epoch}:${c.userId}`,
          userId: c.userId,
          toEmail: c.email,
          payload: {
            kind: job.kind,
            eventId: ev.id,
            title: ev.title,
            whenText: formatWhen(ev.startAt, timeZone),
            timeZone,
            durationMin: ev.durationMin,
            location: ev.location,
            leadMin:
              job.kind === 'lead' && ev.reminderMin > 0 ? ev.reminderMin : null,
            appUrl: this.appUrl,
          },
        };
      });
    const queued = rows.length > 0 ? await tx.enqueue(rows) : 0;
    await tx.finish(job.id, 'done');
    this.log.log(
      `reminder job=${job.id} event=${ev.id} kind=${job.kind} recipients=${rows.length} queued=${queued}`,
    );
  }
}
