import { Module } from '@nestjs/common';
import { PrismaReminderStore } from './prisma-reminder.store';
import { ReminderScheduler } from './reminder.scheduler';
import { ReminderStore } from './reminder-types';

@Module({
  providers: [
    ReminderScheduler,
    { provide: ReminderStore, useClass: PrismaReminderStore },
  ],
})
export class RemindersModule {}
