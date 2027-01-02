import { jsonString } from './tag-json';

export type TagBrief = { id: number; name: string; color: string | null };
export type TagRow = { tag: { id: number; name: string; data: unknown } };

/** Tags as the API shows them: id, name, colour, sorted A to Z. */
export const briefTags = (rows: TagRow[]): TagBrief[] =>
  rows
    .map((r) => ({
      id: r.tag.id,
      name: r.tag.name,
      color: jsonString(r.tag.data, 'color'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
