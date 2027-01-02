import type { ReminderPayload } from '../mail/reminder-template';

export type JobKind = 'lead' | 'start';
export type DueJob = {
  id: string;
  eventId: string;
  kind: JobKind;
  fireAt: Date;
};

export type EventInfo = {
  id: string;
  organizerId: string;
  title: string;
  startAt: Date;
  endAt: Date;
  durationMin: number;
  reminderMin: number;
  timeZone: string;
  location: string | null;
  trashed: boolean;
};

export type Candidate = {
  userId: string;
  email: string;
  verified: boolean;
  timeZone: string | null;
};

export type OutboxRow = {
  idempotencyKey: string;
  userId: string;
  toEmail: string;
  payload: ReminderPayload;
};

/** Everything one job needs, inside one database transaction. */
export interface ReminderTx {
  loadEvent(eventId: string): Promise<EventInfo | null>;
  loadCandidates(eventId: string, organizerId: string): Promise<Candidate[]>;
  enqueue(rows: OutboxRow[]): Promise<number>;
  finish(jobId: string, status: 'done' | 'cancelled'): Promise<void>;
}

export abstract class ReminderStore {
  /** Takes the oldest due job in a transaction, runs fn, commits. False when nothing is due. */
  abstract withNextDueJob(
    fn: (job: DueJob, tx: ReminderTx) => Promise<void>,
  ): Promise<boolean>;
  /** A job that failed waits 5 minutes before the next try. */
  abstract markRetryLater(jobId: string): Promise<void>;
}
