/** Where the encrypted note files live. S3 in production, a folder in development. */
export abstract class NoteStorage {
  abstract put(key: string, data: Uint8Array): Promise<void>;
  abstract get(key: string): Promise<Uint8Array>;
  abstract remove(key: string): Promise<void>;
}
