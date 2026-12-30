import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { WorkspaceNameDto } from './workspace-name.dto';

async function check(name: unknown) {
  const dto = plainToInstance(WorkspaceNameDto, { name });
  return { dto, errors: await validate(dto) };
}

describe('WorkspaceNameDto', () => {
  it('trims the name', async () => {
    const { dto, errors } = await check('  Study  ');
    expect(errors).toHaveLength(0);
    expect(dto.name).toBe('Study');
  });

  it('accepts 1 and 100 characters', async () => {
    expect((await check('a')).errors).toHaveLength(0);
    expect((await check('a'.repeat(100))).errors).toHaveLength(0);
  });

  it('rejects empty, blank and too long names', async () => {
    expect((await check('')).errors.length).toBeGreaterThan(0);
    expect((await check('   ')).errors.length).toBeGreaterThan(0);
    expect((await check('a'.repeat(101))).errors.length).toBeGreaterThan(0);
  });

  it('rejects line breaks, tabs and non-strings', async () => {
    expect((await check('two\nlines')).errors.length).toBeGreaterThan(0);
    expect((await check('a\tb')).errors.length).toBeGreaterThan(0);
    expect((await check(42)).errors.length).toBeGreaterThan(0);
  });
});
