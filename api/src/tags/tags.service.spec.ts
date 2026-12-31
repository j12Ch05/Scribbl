import { PrismaService } from '../common/prisma/prisma.service';
import { jsonString } from './tag-json';
import { TagsService } from './tags.service';

describe('TagsService', () => {
  it('lists the tags sorted A to Z with colour and description', async () => {
    const prisma = {
      tag: {
        findMany: () =>
          Promise.resolve([
            {
              id: 2,
              name: 'Work',
              data: { color: '#1ba1e2', description: 'Professional items' },
            },
            { id: 1, name: 'Personal', data: { color: '#60a917' } },
            { id: 3, name: 'Odd', data: null },
          ]),
      },
    } as unknown as PrismaService;
    const list = await new TagsService(prisma).list();
    expect(list.map((t) => t.name)).toEqual(['Odd', 'Personal', 'Work']);
    expect(list[1]).toEqual({
      id: 1,
      name: 'Personal',
      color: '#60a917',
      description: null,
    });
    expect(list[0]).toEqual({
      id: 3,
      name: 'Odd',
      color: null,
      description: null,
    });
  });
});

describe('jsonString', () => {
  it('returns strings only', () => {
    expect(jsonString({ a: 'x' }, 'a')).toBe('x');
    expect(jsonString({ a: 5 }, 'a')).toBeNull();
    expect(jsonString({}, 'a')).toBeNull();
    expect(jsonString(null, 'a')).toBeNull();
    expect(jsonString('text', 'a')).toBeNull();
  });
});
