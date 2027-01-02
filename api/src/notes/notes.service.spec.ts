import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { CryptoService } from '../common/crypto/crypto.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { NoteStorage } from './note-storage';
import { escapeLike, NotesService } from './notes.service';

const U1 = '00000000-0000-4000-8000-000000000001';
const U2 = '00000000-0000-4000-8000-000000000002';
const W1 = '10000000-0000-4000-8000-000000000001';
const W2 = '10000000-0000-4000-8000-000000000002'; // belongs to U2
const WT = '10000000-0000-4000-8000-000000000003'; // belongs to U1, in the Trash

type WRow = { id: string; userId: string; deletedAt: Date | null };
type NRow = {
  id: string;
  workspaceId: string;
  name: string;
  s3Key: string;
  sizeBytes: number;
  version: number;
  lastEditorId: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};
type NWhere = {
  id?: string;
  workspaceId?: string;
  deletedAt?: null;
  version?: number;
  name?: { startsWith: string; mode: 'insensitive' };
};
type NData = {
  name?: string;
  sizeBytes?: number;
  version?: { increment: number };
  lastEditorId?: string;
  deletedAt?: Date;
};

class MemStorage extends NoteStorage {
  files = new Map<string, Uint8Array>();
  failPut = false;
  put(key: string, data: Uint8Array) {
    if (this.failPut) return Promise.reject(new Error('s3 down'));
    this.files.set(key, data);
    return Promise.resolve();
  }
  get(key: string) {
    const f = this.files.get(key);
    return f ? Promise.resolve(f) : Promise.reject(new Error('missing'));
  }
  remove(key: string) {
    this.files.delete(key);
    return Promise.resolve();
  }
}

const note = (o: Partial<NRow> & { id: string }): NRow => ({
  workspaceId: W1,
  name: 'N',
  s3Key: `notes/${o.id}.enc`,
  sizeBytes: 0,
  version: 1,
  lastEditorId: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  deletedAt: null,
  ...o,
});

function setup(seed: NRow[] = []) {
  const workspaces: WRow[] = [
    { id: W1, userId: U1, deletedAt: null },
    { id: W2, userId: U2, deletedAt: null },
    { id: WT, userId: U1, deletedAt: new Date() },
  ];
  let notes: NRow[] = [...seed];
  const storage = new MemStorage();
  const crypto = new CryptoService({
    get: () => undefined,
  } as unknown as ConfigService);
  crypto.useKeyRing({
    current: 1,
    keys: { '1': randomBytes(32).toString('base64') },
  });

  const hit = (n: NRow, w: NWhere) =>
    (w.id === undefined || n.id === w.id) &&
    (w.workspaceId === undefined || n.workspaceId === w.workspaceId) &&
    (w.deletedAt === undefined || n.deletedAt === w.deletedAt) &&
    (w.version === undefined || n.version === w.version) &&
    (w.name === undefined ||
      n.name.toLowerCase().startsWith(w.name.startsWith.toLowerCase()));

  const noteApi = {
    count: ({ where }: { where: NWhere }) =>
      Promise.resolve(notes.filter((n) => hit(n, where)).length),
    findMany: ({ where }: { where: NWhere }) =>
      Promise.resolve(notes.filter((n) => hit(n, where))),
    findFirst: ({ where }: { where: NWhere }) =>
      Promise.resolve(notes.find((n) => hit(n, where)) ?? null),
    findFirstOrThrow: ({ where }: { where: NWhere }) => {
      const found = notes.find((n) => hit(n, where));
      return found
        ? Promise.resolve(found)
        : Promise.reject(new Error('not found'));
    },
    create: ({
      data,
    }: {
      data: Pick<
        NRow,
        'id' | 'workspaceId' | 'name' | 's3Key' | 'sizeBytes' | 'lastEditorId'
      >;
    }) => {
      const row = note(data);
      notes.push(row);
      return Promise.resolve(row);
    },
    updateMany: ({ where, data }: { where: NWhere; data: NData }) => {
      const found = notes.filter((n) => hit(n, where));
      for (const n of found) {
        if (data.name !== undefined) n.name = data.name;
        if (data.sizeBytes !== undefined) n.sizeBytes = data.sizeBytes;
        if (data.version) n.version += data.version.increment;
        if (data.lastEditorId !== undefined) n.lastEditorId = data.lastEditorId;
        if (data.deletedAt !== undefined) n.deletedAt = data.deletedAt;
        n.updatedAt = new Date();
      }
      return Promise.resolve({ count: found.length });
    },
  };
  const workspaceApi = {
    findFirst: ({ where }: { where: { id: string; deletedAt: null } }) =>
      Promise.resolve(
        workspaces.find(
          (w) => w.id === where.id && w.deletedAt === where.deletedAt,
        ) ?? null,
      ),
  };
  const tx = {
    note: noteApi,
    workspace: workspaceApi,
    $queryRaw: () => Promise.resolve([]),
  };
  const db = {
    ...tx,
    // like the real thing: an error undoes the changes made inside
    $transaction: async <T>(fn: (t: typeof tx) => Promise<T>) => {
      const snapshot = notes.map((n) => ({ ...n }));
      try {
        return await fn(tx);
      } catch (e) {
        notes = snapshot;
        throw e;
      }
    },
  };
  return {
    storage,
    crypto,
    rows: () => notes,
    service: new NotesService(db as unknown as PrismaService, storage, crypto),
  };
}

const bulk = (n: number, trashed = 0): NRow[] =>
  Array.from({ length: n + trashed }, (_, i) =>
    note({ id: `bulk-${i}`, deletedAt: i < trashed ? new Date() : null }),
  );

const code = (c: string) => ({ response: { code: c } });

describe('NotesService create', () => {
  it('stores the content encrypted and returns it with the note', async () => {
    const { service, storage, rows } = setup();
    const n = await service.create(U1, W1, 'Lecture 1', '# Secret plan');
    expect(n).toMatchObject({
      name: 'Lecture 1',
      version: 1,
      content: '# Secret plan',
      sizeBytes: 13,
    });
    expect(Object.keys(n)).not.toContain('s3Key');
    const file = storage.files.get(rows()[0].s3Key);
    expect(file).toBeDefined();
    expect(Buffer.from(file ?? []).includes(Buffer.from('Secret plan'))).toBe(
      false,
    );
  });

  it('starts empty when no content is given', async () => {
    const { service } = setup();
    await expect(service.create(U1, W1, 'Empty')).resolves.toMatchObject({
      content: '',
      sizeBytes: 0,
    });
  });

  it('refuses content of 2 MiB or more, counted in bytes', async () => {
    const { service, storage, rows } = setup();
    await expect(
      service.create(U1, W1, 'Big', 'a'.repeat(2 * 1024 * 1024)),
    ).rejects.toMatchObject(code('NOTE_TOO_LARGE'));
    await expect(
      service.create(U1, W1, 'Big', 'é'.repeat(1024 * 1024)),
    ).rejects.toMatchObject(code('NOTE_TOO_LARGE')); // 2 bytes each
    expect(rows()).toHaveLength(0);
    expect(storage.files.size).toBe(0);
    await expect(
      service.create(U1, W1, 'Fits', 'a'.repeat(2 * 1024 * 1024 - 1)),
    ).resolves.toMatchObject({ name: 'Fits' });
  });

  it('refuses the 10000th live note and ignores trashed ones', async () => {
    const full = setup(bulk(9999));
    await expect(
      full.service.create(U1, W1, 'One too many'),
    ).rejects.toMatchObject(code('NOTE_LIMIT_REACHED'));
    expect(full.storage.files.size).toBe(0);
    const withTrash = setup(bulk(9998, 5));
    await expect(
      withTrash.service.create(U1, W1, 'Fits'),
    ).resolves.toMatchObject({ name: 'Fits' });
  });

  it('leaves no row when the upload fails', async () => {
    const { service, storage, rows } = setup();
    storage.failPut = true;
    await expect(service.create(U1, W1, 'X', 'text')).rejects.toThrow(
      's3 down',
    );
    expect(rows()).toHaveLength(0);
  });

  it("answers 404 for another user's or a trashed workspace", async () => {
    const { service } = setup();
    await expect(service.create(U1, W2, 'X')).rejects.toMatchObject(
      code('WORKSPACE_NOT_FOUND'),
    );
    await expect(service.create(U1, WT, 'X')).rejects.toMatchObject(
      code('WORKSPACE_NOT_FOUND'),
    );
  });
});

describe('NotesService read', () => {
  it('returns the decrypted content', async () => {
    const { service } = setup();
    const n = await service.create(U1, W1, 'A', 'héllo\n==mark==');
    await expect(service.get(U1, n.id)).resolves.toMatchObject({
      id: n.id,
      content: 'héllo\n==mark==',
    });
  });

  it('answers 404 to strangers, for trashed notes and for notes in a trashed workspace', async () => {
    const { service, rows } = setup();
    const n = await service.create(U1, W1, 'A', 'x');
    await expect(service.get(U2, n.id)).rejects.toMatchObject(
      code('NOTE_NOT_FOUND'),
    );
    rows().push(note({ id: 'in-trash-ws', workspaceId: WT }));
    await expect(service.get(U1, 'in-trash-ws')).rejects.toMatchObject(
      code('NOTE_NOT_FOUND'),
    );
    rows()[0].deletedAt = new Date();
    await expect(service.get(U1, n.id)).rejects.toMatchObject(
      code('NOTE_NOT_FOUND'),
    );
  });

  it('lists only live notes of the workspace and searches by prefix, ignoring case', async () => {
    const { service } = setup([
      note({ id: 'a', name: 'Lecture 1' }),
      note({ id: 'b', name: 'lecture 2' }),
      note({ id: 'c', name: 'Shopping' }),
      note({ id: 'd', name: 'Lecture old', deletedAt: new Date() }),
      note({ id: 'e', name: 'Lecture other ws', workspaceId: W2 }),
    ]);
    expect((await service.list(U1, W1)).map((n) => n.id).sort()).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect((await service.list(U1, W1, 'LEC')).map((n) => n.id).sort()).toEqual(
      ['a', 'b'],
    );
    expect(await service.list(U1, W1, 'zzz')).toEqual([]);
    await expect(service.list(U1, W2)).rejects.toMatchObject(
      code('WORKSPACE_NOT_FOUND'),
    );
  });
});

describe('NotesService save (step 24)', () => {
  it('saves with the current version, bumps it and replaces the encrypted file', async () => {
    const { service, storage, rows } = setup();
    const n = await service.create(U1, W1, 'A', 'one');
    const before = storage.files.get(rows()[0].s3Key);
    const saved = await service.update(U1, n.id, {
      version: 1,
      content: 'two two',
    });
    expect(saved).toMatchObject({ version: 2, sizeBytes: 7 });
    expect(Object.keys(saved)).not.toContain('content');
    expect(storage.files.get(rows()[0].s3Key)).not.toEqual(before);
    await expect(service.get(U1, n.id)).resolves.toMatchObject({
      content: 'two two',
      version: 2,
    });
    expect(rows()[0].lastEditorId).toBe(U1);
  });

  it('rejects a stale version with the current one and leaves the file alone', async () => {
    const { service } = setup();
    const n = await service.create(U1, W1, 'A', 'one');
    await service.update(U1, n.id, { version: 1, content: 'two' });
    await expect(
      service.update(U1, n.id, { version: 1, content: 'stale' }),
    ).rejects.toMatchObject({
      response: { code: 'NOTE_VERSION_CONFLICT', currentVersion: 2 },
    });
    await expect(service.get(U1, n.id)).resolves.toMatchObject({
      content: 'two',
      version: 2,
    });
  });

  it('keeps the version when the upload fails', async () => {
    const { service, storage } = setup();
    const n = await service.create(U1, W1, 'A', 'one');
    storage.failPut = true;
    await expect(
      service.update(U1, n.id, { version: 1, content: 'two' }),
    ).rejects.toThrow('s3 down');
    storage.failPut = false;
    await expect(service.get(U1, n.id)).resolves.toMatchObject({
      content: 'one',
      version: 1,
    });
  });

  it('renames without touching the content, and needs something to change', async () => {
    const { service } = setup();
    const n = await service.create(U1, W1, 'Old', 'body');
    await expect(
      service.update(U1, n.id, { version: 1, name: 'New' }),
    ).resolves.toMatchObject({ name: 'New', version: 2 });
    await expect(service.get(U1, n.id)).resolves.toMatchObject({
      content: 'body',
    });
    await expect(
      service.update(U1, n.id, { version: 2 }),
    ).rejects.toMatchObject(code('NOTHING_TO_UPDATE'));
  });

  it('refuses oversized content and strangers', async () => {
    const { service } = setup();
    const n = await service.create(U1, W1, 'A', 'one');
    await expect(
      service.update(U1, n.id, {
        version: 1,
        content: 'a'.repeat(2 * 1024 * 1024),
      }),
    ).rejects.toMatchObject(code('NOTE_TOO_LARGE'));
    await expect(
      service.update(U2, n.id, { version: 1, content: 'x' }),
    ).rejects.toMatchObject(code('NOTE_NOT_FOUND'));
    await expect(service.get(U1, n.id)).resolves.toMatchObject({
      version: 1,
      content: 'one',
    });
  });
});

describe('NotesService delete', () => {
  it('soft-deletes, hides the note and keeps the file for the purge job', async () => {
    const { service, storage, rows } = setup();
    const n = await service.create(U1, W1, 'A', 'x');
    await service.remove(U1, n.id);
    expect(rows()[0].deletedAt).toBeInstanceOf(Date);
    expect(storage.files.size).toBe(1);
    await expect(service.get(U1, n.id)).rejects.toMatchObject(
      code('NOTE_NOT_FOUND'),
    );
    await expect(service.remove(U1, n.id)).rejects.toMatchObject(
      code('NOTE_NOT_FOUND'),
    );
  });

  it("cannot delete another user's note", async () => {
    const { service, rows } = setup();
    const n = await service.create(U1, W1, 'A', 'x');
    await expect(service.remove(U2, n.id)).rejects.toMatchObject(
      code('NOTE_NOT_FOUND'),
    );
    expect(rows()[0].deletedAt).toBeNull();
  });

  describe('escapeLike', () => {
    it('escapes LIKE wildcards and the escape character', () => {
      expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
      expect(escapeLike('plain')).toBe('plain');
    });
  });
});
