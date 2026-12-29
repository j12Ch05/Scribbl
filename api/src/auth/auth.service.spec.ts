import { ConfigService } from '@nestjs/config';
import { CryptoService, KeyRing } from '../common/crypto/crypto.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuthService, SIGNUP_REPLY, TOS_VERSION } from './auth.service';
import { PasswordService } from './password.service';
import { SignUpDto } from './dto/sign-up.dto';

const ring: KeyRing = {
  current: 1,
  keys: { '1': Buffer.alloc(32, 7).toString('base64') },
};

const dto: SignUpDto = {
  firstName: 'Pat',
  lastName: 'Doe',
  email: 'pat@example.com',
  birthDate: '1999-05-17',
  handle: 'pat',
  password: 'Str0ng!pass',
  tosAccepted: true,
};

type CreateArgs = {
  data: Record<string, unknown> & {
    settings: { create: { languageTypeId: number; timezone: string } };
  };
};

const make = (opts: { existing?: boolean; createError?: Error } = {}) => {
  const created: CreateArgs[] = [];
  const prisma = {
    user: {
      findUnique: () => Promise.resolve(opts.existing ? { id: 'u0' } : null),
      create: (args: CreateArgs) => {
        created.push(args);
        return opts.createError
          ? Promise.reject(opts.createError)
          : Promise.resolve({ id: 'u1' });
      },
    },
  } as unknown as PrismaService;

  const crypto = new CryptoService({} as unknown as ConfigService);
  crypto.useKeyRing(ring);

  const service = new AuthService(prisma, crypto, new PasswordService());
  return { service, created, crypto };
};

describe('AuthService.signUp', () => {
  it('creates a user with an argon2id hash and encrypted personal fields', async () => {
    const { service, created, crypto } = make();

    const reply = await service.signUp(dto, '1.2.3.4');

    expect(reply).toEqual(SIGNUP_REPLY);
    expect(created).toHaveLength(1);
    const data = created[0].data;
    expect(data.email).toBe('pat@example.com');
    expect(data.username).toBe('pat');
    expect(data.tosVersion).toBe(TOS_VERSION);
    expect(data.passwordHash).not.toBe(dto.password);
    expect(String(data.passwordHash).startsWith('$argon2id$')).toBe(true);
    expect(
      crypto.decryptField('us_first_name_enc', data.firstNameEnc as Uint8Array),
    ).toBe('Pat');
    expect(
      crypto.decryptField('us_birth_date_enc', data.birthDateEnc as Uint8Array),
    ).toBe('1999-05-17');
  });

  it('stores null for an omitted phone and address', async () => {
    const { service, created } = make();
    await service.signUp(dto, '1.2.3.4');
    expect(created[0].data.phoneEnc).toBeNull();
    expect(created[0].data.addressEnc).toBeNull();
  });

  it('defaults to English and UTC, and honours language and timezone', async () => {
    const a = make();
    await a.service.signUp(dto, 'ip');
    expect(a.created[0].data.settings.create).toMatchObject({
      languageTypeId: 1,
      timezone: 'UTC',
    });

    const b = make();
    await b.service.signUp(
      { ...dto, language: 'fr', timezone: 'Asia/Beirut' },
      'ip',
    );
    expect(b.created[0].data.settings.create).toMatchObject({
      languageTypeId: 2,
      timezone: 'Asia/Beirut',
    });
  });

  it('gives the same reply for a duplicate email and creates nothing', async () => {
    const { service, created } = make({ existing: true });
    const reply = await service.signUp(dto, 'ip');
    expect(reply).toEqual(SIGNUP_REPLY);
    expect(created).toHaveLength(0);
  });

  it('treats a unique-violation race (P2002) as the neutral reply', async () => {
    const err = Object.assign(new Error('dup'), { code: 'P2002' });
    const { service } = make({ createError: err });
    await expect(service.signUp(dto, 'ip')).resolves.toEqual(SIGNUP_REPLY);
  });

  it('rethrows any other database error', async () => {
    const { service } = make({ createError: new Error('boom') });
    await expect(service.signUp(dto, 'ip')).rejects.toThrow('boom');
  });
});
