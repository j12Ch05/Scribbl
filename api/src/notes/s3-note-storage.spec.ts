import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { S3NoteStorage } from './s3-note-storage';

function fakeS3() {
  const sent: unknown[] = [];
  const client = {
    send: (cmd: unknown) => {
      sent.push(cmd);
      if (cmd instanceof GetObjectCommand) {
        return Promise.resolve({
          Body: {
            transformToByteArray: () =>
              Promise.resolve(new Uint8Array([1, 2, 3])),
          },
        });
      }
      return Promise.resolve({});
    },
  } as unknown as S3Client;
  return { sent, storage: new S3NoteStorage('my-bucket', client) };
}

describe('S3NoteStorage', () => {
  it('puts, gets and deletes with the right bucket and key', async () => {
    const { sent, storage } = fakeS3();
    await storage.put('notes/a.enc', new Uint8Array([9]));
    await expect(storage.get('notes/a.enc')).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
    await storage.remove('notes/a.enc');

    expect(sent[0]).toBeInstanceOf(PutObjectCommand);
    expect(sent[1]).toBeInstanceOf(GetObjectCommand);
    expect(sent[2]).toBeInstanceOf(DeleteObjectCommand);
    for (const cmd of sent as { input: { Bucket: string; Key: string } }[]) {
      expect(cmd.input.Bucket).toBe('my-bucket');
      expect(cmd.input.Key).toBe('notes/a.enc');
    }
  });
});
