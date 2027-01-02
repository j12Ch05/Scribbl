import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateNoteDto, UpdateNoteDto } from './note.dto';

const ok = async (cls: new () => object, body: object) =>
  (await validate(plainToInstance(cls, body))).length === 0;

describe('note DTOs', () => {
  it('accepts a normal create and trims the name', async () => {
    const dto = plainToInstance(CreateNoteDto, {
      name: '  Lecture 1  ',
      content: '# Hi',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.name).toBe('Lecture 1');
  });

  it('rejects bad names', async () => {
    expect(await ok(CreateNoteDto, { name: '' })).toBe(false);
    expect(await ok(CreateNoteDto, { name: 'a'.repeat(201) })).toBe(false);
    expect(await ok(CreateNoteDto, { name: 'two\nlines' })).toBe(false);
    expect(await ok(CreateNoteDto, { name: 5 })).toBe(false);
  });

  it('accepts empty content and rejects non-string content', async () => {
    expect(await ok(CreateNoteDto, { name: 'x', content: '' })).toBe(true);
    expect(await ok(CreateNoteDto, { name: 'x', content: 5 })).toBe(false);
  });

  it('update needs a positive integer version', async () => {
    expect(await ok(UpdateNoteDto, { version: 1, content: 'a' })).toBe(true);
    expect(await ok(UpdateNoteDto, { content: 'a' })).toBe(false);
    expect(await ok(UpdateNoteDto, { version: 0 })).toBe(false);
    expect(await ok(UpdateNoteDto, { version: 1.5 })).toBe(false);
    expect(await ok(UpdateNoteDto, { version: '1' })).toBe(false);
  });
});
