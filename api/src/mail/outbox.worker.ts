import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { classifyMailError, describeMailError } from './mail-errors';
import {
  MailAccountInfo,
  MailSender,
  OutboxRow,
  OutboxStore,
} from './mail.types';
import { render, scrub } from './templates';

const POLL_MS = 5_000;
const BATCH = 10;
const MAX_ATTEMPTS = 5;
const MIN = 60_000;
const NO_CAPACITY_MS = MIN;
const LIMIT_PAUSE_MS = 6 * 60 * MIN;
const AUTH_PAUSE_MS = 30 * MIN;
const backoffMs = (attempt: number) => Math.min(2 ** (attempt - 1), 30) * MIN; // 1, 2, 4, 8 ... minutes

@Injectable()
export class OutboxWorker implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(OutboxWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly store: OutboxStore,
    private readonly sender: MailSender,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    if (this.config.get<string>('MAIL_WORKER') === 'off') {
      this.log.warn('Outbox worker is OFF (MAIL_WORKER=off)');
      return;
    }
    if (this.authOff && process.env.NODE_ENV === 'production') {
      throw new Error('MAIL_AUTH=off is for development only');
    }
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.timer.unref();
    this.log.log(`Outbox worker started (every ${POLL_MS / 1000} s)`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private get authOff(): boolean {
    return this.config.get<string>('MAIL_AUTH') === 'off';
  }

  /** One round: returns how many emails were sent. Safe to call while another round is running. */
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      await this.store.recoverStuck();
      for (let i = 0; i < BATCH; i++) {
        const row = await this.store.claimNext();
        if (!row) break;
        if (await this.handle(row)) sent++;
      }
    } catch (e) {
      this.log.error(`outbox round failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
    return sent;
  }

  private async handle(row: OutboxRow): Promise<boolean> {
    const now = new Date();
    const later = (ms: number) => new Date(now.getTime() + ms);

    // A code or link that has expired is worse than no email.
    const expires =
      typeof row.payload.expiresAt === 'string'
        ? Date.parse(row.payload.expiresAt)
        : NaN;
    if (!Number.isNaN(expires) && expires <= now.getTime()) {
      await this.store.markCancelled(row.id, scrub(row.payload));
      this.log.warn(
        `outbox ${row.id} (${row.type}) expired before sending: cancelled`,
      );
      return false;
    }

    const mail = render(row.type, row.payload);
    if (!mail) {
      await this.store.markFailed(row.id, scrub(row.payload));
      this.log.error(`outbox ${row.id}: cannot render type "${row.type}"`);
      return false;
    }

    const accountId = await this.store.pickAccount(row.purpose);
    if (accountId === null) {
      await this.store.release(row.id, later(NO_CAPACITY_MS), false); // no capacity right now: wait
      return false;
    }
    const account = await this.store.getAccount(accountId);
    if (!account) {
      await this.store.release(row.id, later(NO_CAPACITY_MS), false);
      return false;
    }

    const password = this.authOff ? undefined : this.passwordFor(account);
    if (!this.authOff && !password) {
      this.log.error(
        `no SMTP password available for mail account ${account.id} (${account.secretRef})`,
      );
      await this.store.release(row.id, later(AUTH_PAUSE_MS), false);
      return false;
    }

    try {
      const messageId = await this.sender.send(
        { to: row.toEmail, ...mail },
        { address: account.address, password },
      );
      await this.store.markSent(
        row.id,
        account.id,
        messageId,
        scrub(row.payload),
      );
      this.log.log(
        `outbox ${row.id} (${row.type}) sent via account ${account.id}`,
      );
      return true;
    } catch (e) {
      await this.onSendError(row, account, e, now);
      return false;
    }
  }

  private async onSendError(
    row: OutboxRow,
    account: MailAccountInfo,
    e: unknown,
    now: Date,
  ) {
    const later = (ms: number) => new Date(now.getTime() + ms);
    const kind = classifyMailError(e);
    const why = describeMailError(e);

    if (kind === 'limit') {
      await this.store.exhaustAccount(account.id, later(LIMIT_PAUSE_MS));
      await this.store.release(row.id, later(NO_CAPACITY_MS), false);
      this.log.error(
        `mail account ${account.id} hit its sending limit (${why}): paused 6 h`,
      );
    } else if (kind === 'auth') {
      await this.store.exhaustAccount(account.id, later(AUTH_PAUSE_MS));
      await this.store.release(row.id, later(AUTH_PAUSE_MS), false);
      this.log.error(
        `SMTP login failed for mail account ${account.id} (${why}): paused 30 min, check MAIL_APP_PASSWORD`,
      );
    } else if (kind === 'permanent') {
      await this.store.markFailed(row.id, scrub(row.payload));
      this.log.warn(`outbox ${row.id} refused for good (${why}): failed`);
    } else if (row.attempts >= MAX_ATTEMPTS) {
      await this.store.markFailed(row.id, scrub(row.payload));
      this.log.error(
        `outbox ${row.id} failed after ${row.attempts} attempts (${why})`,
      );
    } else {
      await this.store.release(row.id, later(backoffMs(row.attempts)), true);
      this.log.warn(
        `outbox ${row.id} attempt ${row.attempts} failed (${why}): will retry`,
      );
    }
  }

  /** `ma_secret_ref` names a parameter such as /scribbl/prod/MAIL_APP_PASSWORD; deploy.sh puts it in the environment. */
  private passwordFor(account: MailAccountInfo): string | undefined {
    const name = account.secretRef.split('/').pop() ?? '';
    return (name ? this.config.get<string>(name) : undefined) || undefined;
  }
}
