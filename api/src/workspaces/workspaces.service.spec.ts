import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { WorkspacesService } from './workspaces.service';

type Row = {
  id: string;
  userId: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};
type Where = { id?: string; userId?: string; deletedAt?: null };
type Data = { name?: string; deletedAt?: Date };

const U1 = '00000000-0000-4000-8000-000000000001';
const U2 = '00000000-0000-4000-8000-000000000002';

const row = (o: Partial<Row> & { id: string }): Row => ({
  userId: U1,
  name: 'W',
  createdAt: new Date(0),
  updatedAt: new Date(0),
  deletedAt: null,
  ...o,
});

const bulk = (n: number, userId: string, trashed = 0): Row[] =>
  Array.from({ length: n + trashed }, (_, i) =>
    row({
      id: `${userId}-${i}`,
      userId,
      deletedAt: i < trashed ? new Date() : null,
    }),
  );

function fake(seed: Row[] = []) {
  const rows: Row[] = [...seed];
  let seq = 0;
  const hit = (r: Row, w: Where) =>
    (w.id === undefined || r.id === w.id) &&
    (w.userId === undefined || r.userId === w.userId) &&
    (w.deletedAt === undefined || r.deletedAt === w.deletedAt);

  const workspace = {
    count: ({ where }: { where: Where }) =>
      Promise.resolve(rows.filter((r) => hit(r, where)).length),
    findMany: ({ where }: { where: Where }) =>
      Promise.resolve(rows.filter((r) => hit(r, where))),
    findFirst: ({ where }: { where: Where }) =>
      Promise.resolve(rows.find((r) => hit(r, where)) ?? null),
    create: ({ data }: { data: { userId: string; name: string } }) => {
      seq += 1;
      const created = row({ id: `new-${seq}`, ...data });
      rows.push(created);
      return Promise.resolve(created);
    },
    updateMany: ({ where, data }: { where: Where; data: Data }) => {
      const found = rows.filter((r) => hit(r, where));
      for (const r of found) {
        if (data.name !== undefined) r.name = data.name;
        if (data.deletedAt !== undefined) r.deletedAt = data.deletedAt;
        r.updatedAt = new Date();
      }
      return Promise.resolve({ count: found.length });
    },
  };
  const tx = { workspace, $queryRaw: () => Promise.resolve([]) };
  const db = {
    ...tx,
    $transaction: <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx),
  };
  return {
    rows,
    service: new WorkspacesService(db as unknown as PrismaService),
  };
}

describe('WorkspacesService', () => {
  it('creates a workspace as owner and returns only the public fields', async () => {
    const { service } = fake();
    const w = await service.create(U1, 'Study');
    expect(w).toMatchObject({ name: 'Study', role: 'owner' });
    expect(Object.keys(w).sort()).toEqual([
      'createdAt',
      'id',
      'name',
      'role',
      'tags',
      'updatedAt',
    ]);
  });

  it('refuses the 1000th live workspace', async () => {
    const { service } = fake(bulk(999, U1));
    await expect(service.create(U1, 'One too many')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.create(U1, 'One too many')).rejects.toMatchObject({
      response: { code: 'WORKSPACE_LIMIT_REACHED' },
    });
  });

  it('does not count trashed workspaces towards the cap', async () => {
    const { service } = fake(bulk(998, U1, 5));
    await expect(service.create(U1, 'Fits')).resolves.toMatchObject({
      name: 'Fits',
    });
  });

  it('counts the cap per user', async () => {
    const { service } = fake(bulk(999, U2));
    await expect(service.create(U1, 'Mine')).resolves.toMatchObject({
      name: 'Mine',
    });
  });

  it('lists only my live workspaces', async () => {
    const { service } = fake([
      row({ id: 'a', name: 'Mine' }),
      row({ id: 'b', name: 'Trashed', deletedAt: new Date() }),
      row({ id: 'c', name: 'Theirs', userId: U2 }),
    ]);
    const list = await service.list(U1);
    expect(list.map((w) => w.name)).toEqual(['Mine']);
  });

  it("answers 404 for another user's or a trashed workspace", async () => {
    const { service } = fake([
      row({ id: 'theirs', userId: U2 }),
      row({ id: 'trashed', deletedAt: new Date() }),
    ]);
    await expect(service.get(U1, 'theirs')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.get(U1, 'trashed')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.get(U1, 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('renames my workspace', async () => {
    const { service } = fake([row({ id: 'a', name: 'Old' })]);
    await expect(service.rename(U1, 'a', 'New')).resolves.toMatchObject({
      id: 'a',
      name: 'New',
    });
  });

  it("does not rename another user's or a trashed workspace", async () => {
    const { service, rows } = fake([
      row({ id: 'theirs', userId: U2, name: 'Theirs' }),
      row({ id: 'trashed', name: 'Gone', deletedAt: new Date() }),
    ]);
    await expect(service.rename(U1, 'theirs', 'X')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.rename(U1, 'trashed', 'X')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(rows.map((r) => r.name)).toEqual(['Theirs', 'Gone']);
  });

  it('soft-deletes: hidden afterwards, second delete is 404, row is kept', async () => {
    const { service, rows } = fake([row({ id: 'a' })]);
    await service.remove(U1, 'a');
    expect(rows).toHaveLength(1);
    expect(rows[0].deletedAt).toBeInstanceOf(Date);
    await expect(service.get(U1, 'a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.remove(U1, 'a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("cannot delete another user's workspace", async () => {
    const { service, rows } = fake([row({ id: 'theirs', userId: U2 })]);
    await expect(service.remove(U1, 'theirs')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(rows[0].deletedAt).toBeNull();
  });
});
