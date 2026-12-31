import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { briefTags } from '../tags/tag-brief';
import type { TagBrief } from '../tags/tag-brief';

const MAX_INT4 = 2_147_483_647;
const tagNotFound = () => new NotFoundException({ code: 'TAG_NOT_FOUND' });

@Injectable()
export class WorkspaceTagsService {
  constructor(private readonly prisma: PrismaService) {}

  add(userId: string, workspaceId: string, tagId: number): Promise<TagBrief[]> {
    return this.change(userId, workspaceId, tagId, true);
  }

  remove(
    userId: string,
    workspaceId: string,
    tagId: number,
  ): Promise<TagBrief[]> {
    return this.change(userId, workspaceId, tagId, false);
  }

  private async change(
    userId: string,
    workspaceId: string,
    tagId: number,
    add: boolean,
  ): Promise<TagBrief[]> {
    if (!Number.isInteger(tagId) || tagId < 1 || tagId > MAX_INT4)
      throw tagNotFound();
    return this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.findFirst({
        where: { id: workspaceId, userId: userId, deletedAt: null },
        select: { id: true },
      });
      if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND' });
      if (add) {
        const tag = await tx.tag.findUnique({
          where: { id: tagId },
          select: { id: true },
        });
        if (!tag) throw tagNotFound();
        await tx.workspaceTag.createMany({
          data: [{ workspaceId, tagId }],
          skipDuplicates: true,
        });
      } else {
        await tx.workspaceTag.deleteMany({ where: { workspaceId, tagId } });
      }
      const rows = await tx.workspaceTag.findMany({
        where: { workspaceId },
        select: { tag: { select: { id: true, name: true, data: true } } },
      });
      return briefTags(rows);
    });
  }
}
