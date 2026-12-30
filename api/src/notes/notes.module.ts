import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { AuthModule } from '../auth/auth.module';
import { LocalNoteStorage } from './local-note-storage';
import { NoteStorage } from './note-storage';
import { NotesController } from './notes.controller';
import { NotesService } from './notes.service';
import { S3NoteStorage } from './s3-note-storage';

@Module({
  imports: [AuthModule], // for JwtAuthGuard (CryptoModule and PrismaModule are global)
  controllers: [NotesController],
  providers: [
    NotesService,
    {
      provide: NoteStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService): NoteStorage => {
        const bucket = config.get<string>('NOTES_BUCKET');
        if (bucket) {
          const region = config.get<string>('AWS_REGION') || 'eu-central-1';
          return new S3NoteStorage(bucket, new S3Client({ region }));
        }
        if (process.env.NODE_ENV === 'production') {
          throw new Error('NOTES_BUCKET is required in production');
        }
        return new LocalNoteStorage(
          config.get<string>('NOTES_LOCAL_DIR') || '.local-notes',
        );
      },
    },
  ],
})
export class NotesModule {}
