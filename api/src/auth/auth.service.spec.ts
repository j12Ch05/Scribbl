import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { CryptoService, KeyRing } from '../common/crypto/crypto.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuthService, SIGNUP_REPLY, TOS_VERSION } from './auth.service';
import { PasswordService } from './password.service';
import { SignUpDto } from './dto/sign-up.dto';
import { LoginDto } from './dto/login.dto';
import { sha256 } from './auth.util';
import type { AccessPayload } from './auth.types';
import { ChallengeService } from './challenge.service';

const ring: KeyRing = {
  current: 1,
  keys: { '1': Buffer.alloc(32, 7).toString('base64') },
};
const SECRET = 'a'.repeat(40);
const PASSWORD = 'Str0ng!pass';
const HOUR = 3_600_000;

const dto: SignUpDto = {
  firstName: 'Pat',
  lastName: 'Doe',
  email: 'pat@example.com',
  birthDate: '1999-05-17',
  handle: 'pat',
  password: PASSWORD,
  tosAccepted: true,
};
const login: LoginDto = { email: 'pat@example.com', password: PASSWORD };
const meta = { ip: '1.2.3.4', userAgent: 'jest' };

// ---------- a tiny in-memory stand-in for the database ----------
type User = {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  failedLogins: number;
  lockedUntil: Date | null;
  deletedAt: Date | null;
};
type SessionData = {
  userId: string;
  refreshHash: Uint8Array;
  expiresAt: Date;
  userAgent: string | null;
  ip: string | null;
};
type Session = SessionData & {
  id: string;
  revokedAt: Date | null;
  revokedReason: string | null;
};
type CreateArgs = {
  data: Record<string, unknown> & {
    settings: { create: { languageTypeId: number; timezone: string } };
  };
};
type UpdateData = {
  failedLogins?: number | { increment: number };
  lockedUntil?: Date | null;
};
type World = {
  users: User[];
  sessions: Session[];
  created: CreateArgs[];
  createError?: Error;
  sessionCreateErrors: Error[];
};

const newWorld = (): World => ({
  users: [],
  sessions: [],
  created: [],
  sessionCreateErrors: [],
});

const buildPrisma = (w: World): PrismaService => {
  const prisma: Record<string, unknown> = {
    user: {
      findUnique: ({ where }: { where: { email: string } }) =>
        Promise.resolve(w.users.find((u) => u.email === where.email) ?? null),
      create: (args: CreateArgs) => {
        w.created.push(args);
        return w.createError
          ? Promise.reject(w.createError)
          : Promise.resolve({ id: 'u1' });
      },
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: UpdateData;
      }) => {
        const u = w.users.find((x) => x.id === where.id);
        if (!u) return Promise.reject(new Error('no such user'));
        if (typeof data.failedLogins === 'number')
          u.failedLogins = data.failedLogins;
        else if (data.failedLogins)
          u.failedLogins += data.failedLogins.increment;
        if (data.lockedUntil !== undefined) u.lockedUntil = data.lockedUntil;
        return Promise.resolve({ failedLogins: u.failedLogins });
      },
    },
    session: {
      updateMany: ({
        where,
        data,
      }: {
        where: { userId: string; revokedAt: null };
        data: { revokedAt: Date; revokedReason: string };
      }) => {
        for (const s of w.sessions) {
          if (s.userId === where.userId && s.revokedAt === null) {
            s.revokedAt = data.revokedAt;
            s.revokedReason = data.revokedReason;
          }
        }
        return Promise.resolve({ count: 0 });
      },
      create: ({ data }: { data: SessionData }) => {
        const err = w.sessionCreateErrors.shift();
        if (err) return Promise.reject(err);
        const s: Session = {
          id: `s${w.sessions.length + 1}`,
          revokedAt: null,
          revokedReason: null,
          ...data,
        };
        w.sessions.push(s);
        return Promise.resolve({ id: s.id });
      },
    },
    $transaction: (arg: unknown) =>
      Array.isArray(arg)
        ? Promise.all(arg as Promise<unknown>[])
        : (arg as (tx: unknown) => Promise<unknown>)(prisma),
  };
  return prisma as unknown as PrismaService;
};

class CountingPasswords extends PasswordService {
  calls = 0;
  override verify(hash: string, plain: string): Promise<boolean> {
    this.calls++;
    return super.verify(hash, plain);
  }
}

let HASH = '';
beforeAll(async () => {
  HASH = await new PasswordService().hash(PASSWORD);
});
const make = async (w: World = newWorld()) => {
  const crypto = new CryptoService({} as unknown as ConfigService);
  crypto.useKeyRing(ring);
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { algorithm: 'HS256', expiresIn: 1800 },
  });
  const passwords = new CountingPasswords();
  const issued: string[] = [];
  const challenges = {
    issueVerification: (u: { id: string }) => {
      issued.push(u.id);
      return Promise.resolve('sent');
    },
  } as unknown as ChallengeService;
  const service = new AuthService(
    buildPrisma(w),
    crypto,
    passwords,
    jwt,
    challenges,
  );
  await service.onModuleInit();
  return { service, w, crypto, jwt, passwords, issued };
};

const addUser = (w: World, over: Partial<User> = {}): User => {
  const u: User = {
    id: 'u1',
    username: 'pat',
    email: 'pat@example.com',
    passwordHash: HASH,
    emailVerifiedAt: null,
    failedLogins: 0,
    lockedUntil: null,
    deletedAt: null,
    ...over,
  };
  w.users.push(u);
  return u;
};

const activeSession = (userId: string): Session => ({
  id: 's0',
  userId,
  refreshHash: sha256('old'),
  expiresAt: new Date(Date.now() + HOUR),
  userAgent: null,
  ip: null,
  revokedAt: null,
  revokedReason: null,
});

/** Returns the error body of a rejected call, or 'NO_ERROR'. */
const errorBody = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    return (e as UnauthorizedException).getResponse();
  }
  return 'NO_ERROR';
};
const INVALID = { code: 'INVALID_CREDENTIALS' };

// ---------------------------------------------------------------- sign up
describe('AuthService.signUp', () => {
  it('creates a user with an argon2id hash and encrypted personal fields', async () => {
    const { service, w, crypto } = await make();

    const reply = await service.signUp(dto, '1.2.3.4');

    expect(reply).toEqual(SIGNUP_REPLY);
    expect(w.created).toHaveLength(1);
    const data = w.created[0].data;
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
    const { service, w } = await make();
    await service.signUp(dto, '1.2.3.4');
    expect(w.created[0].data.phoneEnc).toBeNull();
    expect(w.created[0].data.addressEnc).toBeNull();
  });

  it('defaults to English and UTC, and honours language and timezone', async () => {
    const a = await make();
    await a.service.signUp(dto, 'ip');
    expect(a.w.created[0].data.settings.create).toMatchObject({
      languageTypeId: 1,
      timezone: 'UTC',
    });

    const b = await make();
    await b.service.signUp(
      { ...dto, language: 'fr', timezone: 'Asia/Beirut' },
      'ip',
    );
    expect(b.w.created[0].data.settings.create).toMatchObject({
      languageTypeId: 2,
      timezone: 'Asia/Beirut',
    });
  });

  it('gives the same reply for a duplicate email and creates nothing', async () => {
    const { service, w } = await make();
    addUser(w);
    const reply = await service.signUp(dto, 'ip');
    expect(reply).toEqual(SIGNUP_REPLY);
    expect(w.created).toHaveLength(0);
  });

  it('treats a unique-violation race (P2002) as the neutral reply', async () => {
    const { service, w } = await make();
    w.createError = Object.assign(new Error('dup'), { code: 'P2002' });
    await expect(service.signUp(dto, 'ip')).resolves.toEqual(SIGNUP_REPLY);
  });

  it('rethrows any other database error', async () => {
    const { service, w } = await make();
    w.createError = new Error('boom');
    await expect(service.signUp(dto, 'ip')).rejects.toThrow('boom');
  });

  it('queues a verification email for a new user and not for a duplicate', async () => {
    const a = await make();
    await a.service.signUp(dto, 'ip');
    expect(a.issued).toEqual(['u1']);

    const b = await make();
    addUser(b.w);
    await b.service.signUp(dto, 'ip');
    expect(b.issued).toEqual([]);
  });
});

// ---------------------------------------------------------------- login
describe('AuthService.login', () => {
  it('signs in, stores only the hash of the refresh token and returns a JWT with sid', async () => {
    const { service, w, jwt } = await make();
    const u = addUser(w, { failedLogins: 3 });

    const r = await service.login(login, meta);

    expect(r.user).toEqual({ handle: 'pat', emailVerified: false });
    expect(w.sessions).toHaveLength(1);
    const s = w.sessions[0];
    expect(s.userId).toBe('u1');
    expect(
      Buffer.from(s.refreshHash).equals(Buffer.from(sha256(r.refreshToken))),
    ).toBe(true);
    expect(s.refreshHash).toHaveLength(32);
    expect(s.ip).toBe('1.2.3.4');
    expect(u.failedLogins).toBe(0);

    const payload = await jwt.verifyAsync<AccessPayload>(r.accessToken);
    expect(payload.sub).toBe('u1');
    expect(payload.sid).toBe(s.id);
  });

  it('reports a verified email', async () => {
    const { service, w } = await make();
    addUser(w, { emailVerifiedAt: new Date() });
    const r = await service.login(login, meta);
    expect(r.user.emailVerified).toBe(true);
  });

  it('gives the same neutral error for a wrong password, an unknown email and a deleted account', async () => {
    const { service, w } = await make();
    addUser(w);
    addUser(w, { id: 'u2', email: 'gone@example.com', deletedAt: new Date() });

    expect(
      await errorBody(
        service.login({ ...login, password: 'Wrong!pass1' }, meta),
      ),
    ).toEqual(INVALID);
    expect(
      await errorBody(
        service.login({ ...login, email: 'nobody@example.com' }, meta),
      ),
    ).toEqual(INVALID);
    expect(
      await errorBody(
        service.login({ ...login, email: 'gone@example.com' }, meta),
      ),
    ).toEqual(INVALID);
    expect(w.sessions).toHaveLength(0);
  });

  it('counts a wrong password', async () => {
    const { service, w } = await make();
    const u = addUser(w);
    await errorBody(service.login({ ...login, password: 'Wrong!pass1' }, meta));
    expect(u.failedLogins).toBe(1);
  });

  it('still runs a password check for an unknown email (timing)', async () => {
    const { service, passwords } = await make();
    await errorBody(
      service.login({ ...login, email: 'nobody@example.com' }, meta),
    );
    expect(passwords.calls).toBe(1);
  });

  it('locks for 24 h on the 10th failure and revokes the active session', async () => {
    const { service, w } = await make();
    const u = addUser(w, { failedLogins: 9 });
    w.sessions.push(activeSession('u1'));

    await errorBody(service.login({ ...login, password: 'Wrong!pass1' }, meta));

    expect(u.failedLogins).toBe(10);
    const ms = (u.lockedUntil?.getTime() ?? 0) - Date.now();
    expect(ms).toBeGreaterThan(23.9 * HOUR);
    expect(ms).toBeLessThanOrEqual(24 * HOUR);
    expect(w.sessions[0].revokedReason).toBe('locked');
  });

  it('refuses a locked account even with the right password', async () => {
    const { service, w } = await make();
    const u = addUser(w, {
      failedLogins: 10,
      lockedUntil: new Date(Date.now() + HOUR),
    });

    expect(await errorBody(service.login(login, meta))).toEqual(INVALID);
    expect(w.sessions).toHaveLength(0);
    expect(u.failedLogins).toBe(10);
  });

  it('starts a fresh count after the lock has expired', async () => {
    const { service, w } = await make();
    const u = addUser(w, {
      failedLogins: 10,
      lockedUntil: new Date(Date.now() - 1000),
    });

    await errorBody(service.login({ ...login, password: 'Wrong!pass1' }, meta));

    expect(u.failedLogins).toBe(1);
    expect(u.lockedUntil).toBeNull();
  });

  it('signs in again after the lock has expired and clears the counters', async () => {
    const { service, w } = await make();
    const u = addUser(w, {
      failedLogins: 10,
      lockedUntil: new Date(Date.now() - 1000),
    });

    const r = await service.login(login, meta);

    expect(r.user.handle).toBe('pat');
    expect(u.failedLogins).toBe(0);
    expect(u.lockedUntil).toBeNull();
  });

  it('a new sign-in revokes the previous session (single session)', async () => {
    const { service, w } = await make();
    addUser(w);
    w.sessions.push(activeSession('u1'));

    await service.login(login, meta);

    expect(w.sessions).toHaveLength(2);
    expect(w.sessions[0].revokedReason).toBe('replaced_by_new_login');
    expect(w.sessions.filter((s) => s.revokedAt === null)).toHaveLength(1);
  });

  it('retries once when two sign-ins collide on the unique index (P2002)', async () => {
    const { service, w } = await make();
    addUser(w);
    w.sessionCreateErrors.push(
      Object.assign(new Error('dup'), { code: 'P2002' }),
    );

    const r = await service.login(login, meta);

    expect(r.accessToken).toBeTruthy();
    expect(w.sessions.filter((s) => s.revokedAt === null)).toHaveLength(1);
  });

  it('gives up if the retry also fails', async () => {
    const { service, w } = await make();
    addUser(w);
    const dup = () => Object.assign(new Error('dup'), { code: 'P2002' });
    w.sessionCreateErrors.push(dup(), dup());

    await expect(service.login(login, meta)).rejects.toThrow('dup');
  });
});
