import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { jsonString } from './tag-json';

export type TagView = {
  id: number;
  name: string;
  color: string | null;
  description: string | null;
};

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The fixed list of tags, sorted A to Z. */
  async list(): Promise<TagView[]> {
    const rows = await this.prisma.tag.findMany({
      select: { id: true, name: true, data: true },
    });
    return rows
      .map((r) => ({
        id: r.id,
        name: r.name,
        color: jsonString(r.data, 'color'),
        description: jsonString(r.data, 'description'),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
