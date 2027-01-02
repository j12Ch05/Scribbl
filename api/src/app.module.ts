import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './common/prisma/prisma.module';
import { CryptoModule } from './common/crypto/crypto.module';
import { HealthController } from './health/health.module';
import { RecaptchaModule } from './common/recaptcha/recaptcha.module';
import { AuthModule } from './auth/auth.module';
import { MailModule } from './mail/mail.module';
import { WorkspacesModule } from './workspaces/workspaces.module';
import { NotesModule } from './notes/notes.module';
import { TagsModule } from './tags/tags.module';
import { EventsModule } from './events/events.module';
import { RemindersModule } from './reminders/reminders.module';
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    PrismaModule,
    CryptoModule,
    RecaptchaModule,
    AuthModule,
    MailModule,
    WorkspacesModule,
    NotesModule,
    TagsModule,
    EventsModule,
    RemindersModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
