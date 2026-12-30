export type MailPurposeName = 'security' | 'reminder' | 'invite';

export type OutboxRow = {
  id: string;
  toEmail: string;
  purpose: MailPurposeName;
  type: string;
  payload: Record<string, unknown>;
  attempts: number; // already includes the attempt being made now
};

export type MailAccountInfo = {
  id: number;
  address: string;
  secretRef: string;
};
export type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};
export type AccountCreds = { address: string; password?: string };

/** Everything the worker needs from the database. A class, so Nest can inject it and tests can fake it. */
export abstract class OutboxStore {
  abstract recoverStuck(): Promise<void>;
  abstract claimNext(): Promise<OutboxRow | null>;
  abstract pickAccount(purpose: MailPurposeName): Promise<number | null>;
  abstract getAccount(id: number): Promise<MailAccountInfo | null>;
  abstract markSent(
    id: string,
    accountId: number,
    messageId: string,
    payload: Record<string, string>,
  ): Promise<void>;
  abstract markCancelled(
    id: string,
    payload: Record<string, string>,
  ): Promise<void>;
  abstract markFailed(
    id: string,
    payload: Record<string, string>,
  ): Promise<void>;
  abstract release(
    id: string,
    sendAfter: Date,
    countAttempt: boolean,
  ): Promise<void>;
  abstract exhaustAccount(id: number, until: Date): Promise<void>;
}

/** Sends one email and returns the provider's message id. */
export abstract class MailSender {
  abstract send(mail: OutgoingMail, account: AccountCreds): Promise<string>;
}
