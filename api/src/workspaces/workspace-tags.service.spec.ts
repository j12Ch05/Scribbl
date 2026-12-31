import { PrismaService } from '../common/prisma/prisma.service';
import { WorkspaceTagsService } from './workspace-tags.service';

const U1 = '00000000-0000-4000-8000-000000000001';
const U2 = '00000000-0000-4000-8000-000000000002';
type WsRow = { id: string; userId: string; deletedAt: Date | null };
type WtRow = { workspaceId: string; tagId: number };

function setup(workspaces: WsRow[]) {
  const tags = [
    { id: 1, name: 'Work', data: { color: '#1ba1e2' } },
    { id: 2, name: 'Personal', data: { color: '#60a917' } },
    { id: 3, name: 'Study', data: { color: '#fa6800' } },
  ];
  let links: WtRow[] = [];
  const tx = {
    workspace: {
      findFirst: ({
        where,
      }: {
        where: { id: string; userId: string; deletedAt: null };
      }) =>
        Promise.resolve(
          workspaces.find(
            (w) =>
              w.id === where.id &&
              w.userId === where.userId &&
              w.deletedAt === where.deletedAt,
          ) ?? null,
        ),
    },
    tag: {
      findUnique: ({ where }: { where: { id: number } }) =>
        Promise.resolve(tags.find((t) => t.id === where.id) ?? null),
    },
    workspaceTag: {
      createMany: ({ data }: { data: WtRow[] }) => {
        for (const d of data) {
          if (
            !links.some(
              (l) => l.workspaceId === d.workspaceId && l.tagId === d.tagId,
            )
          )
            links.push(d);
        }
        return Promise.resolve({ count: data.length });
      },
      deleteMany: ({ where }: { where: WtRow }) => {
        links = links.filter(
          (l) =>
            !(l.workspaceId === where.workspaceId && l.tagId === where.tagId),
        );
        return Promise.resolve({ count: 1 });
      },
      findMany: ({ where }: { where: { workspaceId: string } }) =>
        Promise.resolve(
          links
            .filter((l) => l.workspaceId === where.workspaceId)
            .flatMap((l) => {
              const tag = tags.find((t) => t.id === l.tagId);
              return tag ? [{ tag }] : [];
            }),
        ),
    },
  };
  const db = {
    ...tx,
    $transaction: <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx),
  };
  return new WorkspaceTagsService(db as unknown as PrismaService);
}

const code = (c: string) => ({ response: { code: c } });
const mine: WsRow = { id: 'w1', userId: U1, deletedAt: null };

describe('WorkspaceTagsService', () => {
  it('adds tags sorted A to Z, once even when asked twice', async () => {
    const s = setup([mine]);
    await s.add(U1, 'w1', 1);
    await s.add(U1, 'w1', 3);
    const again = await s.add(U1, 'w1', 3);
    expect(again.map((t) => t.name)).toEqual(['Study', 'Work']);
    expect(again[1]).toEqual({ id: 1, name: 'Work', color: '#1ba1e2' });
  });

  it('removes a tag, and removing a missing one is fine', async () => {
    const s = setup([mine]);
    await s.add(U1, 'w1', 1);
    await s.add(U1, 'w1', 3);
    expect((await s.remove(U1, 'w1', 3)).map((t) => t.name)).toEqual(['Work']);
    expect((await s.remove(U1, 'w1', 3)).map((t) => t.name)).toEqual(['Work']);
  });

  it('refuses unknown or out-of-range tag ids', async () => {
    const s = setup([mine]);
    await expect(s.add(U1, 'w1', 99)).rejects.toMatchObject(
      code('TAG_NOT_FOUND'),
    );
    await expect(s.add(U1, 'w1', 0)).rejects.toMatchObject(
      code('TAG_NOT_FOUND'),
    );
    await expect(s.add(U1, 'w1', 99_999_999_999)).rejects.toMatchObject(
      code('TAG_NOT_FOUND'),
    );
  });

  it('answers 404 for strangers, missing and trashed workspaces', async () => {
    const s = setup([
      mine,
      { id: 'w2', userId: U2, deletedAt: null },
      { id: 'w3', userId: U1, deletedAt: new Date() },
    ]);
    await expect(s.add(U1, 'w2', 1)).rejects.toMatchObject(
      code('WORKSPACE_NOT_FOUND'),
    );
    await expect(s.add(U1, 'w3', 1)).rejects.toMatchObject(
      code('WORKSPACE_NOT_FOUND'),
    );
    await expect(s.remove(U1, 'nope', 1)).rejects.toMatchObject(
      code('WORKSPACE_NOT_FOUND'),
    );
  });
});
