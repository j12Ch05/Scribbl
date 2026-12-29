import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SignUpDto } from './sign-up.dto';

const valid: Record<string, unknown> = {
  firstName: 'Pat',
  lastName: 'Doe',
  email: 'pat@example.com',
  birthDate: '1999-05-17',
  handle: 'pat',
  password: 'Str0ng!pass',
  tosAccepted: true,
};

const check = async (over: Record<string, unknown> = {}) => {
  const inst = plainToInstance(SignUpDto, { ...valid, ...over });
  const errors = await validate(inst, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return { inst, props: errors.map((e) => e.property) };
};

describe('SignUpDto', () => {
  it('accepts a valid body, trims and lowercases the email', async () => {
    const { inst, props } = await check({ email: '  Pat@Example.COM ' });
    expect(props).toEqual([]);
    expect(inst.email).toBe('pat@example.com');
  });

  it('accepts optional fields when present', async () => {
    const { props } = await check({
      phone: '+961 70 123 456',
      address: 'Beirut',
      language: 'fr',
      timezone: 'Asia/Beirut',
    });
    expect(props).toEqual([]);
  });

  it.each([
    ['no symbol', 'Password1'],
    ['no uppercase', 'str0ng!pass'],
    ['no lowercase', 'STR0NG!PASS'],
    ['no digit', 'Strong!pass'],
    ['too short', 'St0!aaa'],
    ['too long', 'Aa1!' + 'a'.repeat(125)],
  ])('rejects a password with %s', async (_label, password) => {
    expect((await check({ password })).props).toContain('password');
  });

  it('rejects tosAccepted false or missing', async () => {
    expect((await check({ tosAccepted: false })).props).toContain(
      'tosAccepted',
    );
    expect((await check({ tosAccepted: undefined })).props).toContain(
      'tosAccepted',
    );
  });

  it.each(['1999-02-30', '17/05/1999', '1999-5-17', 'abc'])(
    'rejects birth date %s',
    async (birthDate) => {
      expect((await check({ birthDate })).props).toContain('birthDate');
    },
  );

  it('rejects a bad email, phone and language', async () => {
    expect((await check({ email: 'not-an-email' })).props).toContain('email');
    expect((await check({ phone: 'abc' })).props).toContain('phone');
    expect((await check({ language: 'de' })).props).toContain('language');
  });

  it('rejects unknown fields', async () => {
    expect((await check({ isAdmin: true })).props).toContain('isAdmin');
  });
});
