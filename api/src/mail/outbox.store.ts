import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  MailAccountInfo,
  MailPurposeName,
  OutboxRow,
  OutboxStore,
} from './mail.types';

const STUCK_AFTER_MS = 5 * 60_000;

@Injectable()
export class PrismaOutboxStore extends OutboxStore {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recoverStuck(): Promise<void> {
    await this.prisma.emailOutbox.updateMany({
      where: {
        status: 'processing',
        sendAfter: { lt: new Date(Date.now() - STUCK_AFTER_MS) },
      },
      data: { status: 'pending' },
    });
  }

  /** One atomic statement: take the best due row, mark it processing, count the attempt. */
  async claimNext(): Promise<OutboxRow | null> {
    const rows = await this.prisma.$queryRaw<OutboxRow[]>`
      UPDATE email_outbox
         SET eo_status = 'processing', eo_attempts = eo_attempts + 1, eo_send_after = now()
       WHERE eo_id = (
         SELECT eo_id FROM email_outbox
          WHERE eo_status = 'pending' AND eo_send_after <= now()
          ORDER BY eo_priority, eo_send_after
          LIMIT 1
          FOR UPDATE SKIP LOCKED
       )
      RETURNING eo_id AS id, eo_to_email AS "toEmail", eo_purpose::text AS purpose,
                eo_type AS type, eo_payload AS payload, eo_attempts AS attempts`;
    return rows.length ? rows[0] : null;
  }

  async pickAccount(purpose: MailPurposeName): Promise<number | null> {
    const rows = await this.prisma.$queryRaw<{ id: number | null }[]>`
      SELECT pick_mail_account(${purpose}::mail_purpose) AS id`;
    return rows.length ? rows[0].id : null;
  }

  getAccount(id: number): Promise<MailAccountInfo | null> {
    return this.prisma.mailAccount.findUnique({
      where: { id },
      select: { id: true, address: true, secretRef: true },
    });
  }

  async markSent(
    id: string,
    accountId: number,
    messageId: string,
    payload: Record<string, string>,
  ) {
    await this.prisma.emailOutbox.update({
      where: { id },
      data: {
        status: 'sent',
        sentAt: new Date(),
        mailAccountId: accountId,
        providerMsgId: messageId,
        payload,
      },
    });
  }

  async markCancelled(id: string, payload: Record<string, string>) {
    await this.prisma.emailOutbox.update({
      where: { id },
      data: { status: 'cancelled', payload },
    });
  }

  async markFailed(id: string, payload: Record<string, string>) {
    await this.prisma.emailOutbox.update({
      where: { id },
      data: { status: 'failed', payload },
    });
  }

  async release(id: string, sendAfter: Date, countAttempt: boolean) {
    await this.prisma.emailOutbox.update({
      where: { id },
      data: {
        status: 'pending',
        sendAfter,
        ...(countAttempt ? {} : { attempts: { decrement: 1 } }),
      },
    });
  }

  async exhaustAccount(id: number, until: Date) {
    await this.prisma.mailAccount.update({
      where: { id },
      data: { exhaustedUntil: until },
    });
  }
}
