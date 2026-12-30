import { Module } from '@nestjs/common';
import { MailSender, OutboxStore } from './mail.types';
import { OutboxWorker } from './outbox.worker';
import { PrismaOutboxStore } from './outbox.store';
import { SmtpMailSender } from './smtp.sender';

@Module({
  providers: [
    { provide: OutboxStore, useClass: PrismaOutboxStore },
    { provide: MailSender, useClass: SmtpMailSender },
    OutboxWorker,
  ],
})
export class MailModule {}
