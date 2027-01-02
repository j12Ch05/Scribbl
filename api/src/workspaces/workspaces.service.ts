import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { briefTags } from '../tags/tag-brief';
import type { TagBrief, TagRow } from '../tags/tag-brief';

export const MAX_WORKSPACES = 999;

const SELECT = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  tags: { select: { tag: { select: { id: true, name: true, data: true } } } },
} as const;

type Row = {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  tags?: TagRow[];
};
export type WorkspaceView = Omit<Row, 'tags'> & {
  role: 'owner';
  tags: TagBrief[];
};

/** Explicit mapping: nothing else (owner id, trash fields) can leak into a response. */
const view = (w: Row): WorkspaceView => ({
  id: w.id,
  name: w.name,
  role: 'owner',
  createdAt: w.createdAt,
  updatedAt: w.updatedAt,
  tags: briefTags(w.tags ?? []),
});

const notFound = () => new NotFoundException({ code: 'WORKSPACE_NOT_FOUND' });

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<WorkspaceView[]> {
    const rows = await this.prisma.workspace.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: SELECT,
    });
    return rows.map(view);
  }

  async get(userId: string, id: string): Promise<WorkspaceView> {
    const row = await this.prisma.workspace.findFirst({
      where: { id, userId, deletedAt: null },
      select: SELECT,
    });
    if (!row) throw notFound();
    return view(row);
  }

  async create(userId: string, name: string): Promise<WorkspaceView> {
    return this.prisma.$transaction(async (tx) => {
      // The cap is a count, so two parallel requests could both see 998 and both insert.
      // Locking the owner's row makes creates for one user run one after the other.
      await tx.$queryRaw<{ u_id: string }[]>`
        SELECT u_id FROM users WHERE u_id = ${userId}::uuid FOR UPDATE`;

      const live = await tx.workspace.count({
        where: { userId, deletedAt: null }, // trashed workspaces do not count
      });
      if (live >= MAX_WORKSPACES) {
        throw new ConflictException({ code: 'WORKSPACE_LIMIT_REACHED' });
      }

      const row = await tx.workspace.create({
        data: { userId, name },
        select: SELECT,
      });
      return view(row);
    });
  }

  async rename(
    userId: string,
    id: string,
    name: string,
  ): Promise<WorkspaceView> {
    const res = await this.prisma.workspace.updateMany({
      where: { id, userId, deletedAt: null },
      data: { name },
    });
    if (res.count === 0) throw notFound();
    return this.get(userId, id);
  }

  /** Soft delete: the database trigger fills w_purge_after. */
  async remove(userId: string, id: string): Promise<void> {
    const res = await this.prisma.workspace.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (res.count === 0) throw notFound();
  }
}
