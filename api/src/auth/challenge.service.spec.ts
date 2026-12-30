import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { ChallengeService } from './challenge.service';
import { PasswordService } from './password.service';

const CONFIG: Record<string, string> = {
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  PUBLIC_BASE_URL: 'https://app.example.com/', // trailing slash on purpose: the service trims it
};
const config = {
  getOrThrow: (key: string) => CONFIG[key],
} as unknown as ConfigService;

const MIN = 60_000;
const target = { id: 'u1', email: 'pat@example.com', handle: 'pat' };
const NEW_PASSWORD = 'New!Passw0rd';

// ---------- a tiny in-memory stand-in for the database ----------
type User = {
  id: string;
  email: string;
  username: string;
  emailVerifiedAt: Date | null;
  deletedAt: Date | null;
  passwordHash: string;
  failedLogins: number;
  lockedUntil: Date | null;
};
type Challenge = {
  id: string;
  userId: string;
  purpose: string;
  codeHash: Uint8Array;
  createdAt: Date;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
};
type Outbox = {
  userId: string;
  toEmail: string;
  purpose: string;
  type: string;
  priority: number;
  idempotencyKey: string;
  payload: Record<string, unknown>;
};
type Session = {
  userId: string;
  revokedAt: Date | null;
  revokedReason: string | null;
};
type World = {
  users: User[];
  challenges: Challenge[];
  outbox: Outbox[];
  sessions: Session[];
  failOutbox?: boolean;
};
type ChWhere = {
  id?: string;
  userId?: string;
  purpose?: string;
  consumedAt?: null;
  expiresAt?: { gt: Date };
  attempts?: { lt: number };
  createdAt?: { gt: Date };
};
type UserWhere = {
  id?: string;
  email?: string;
  deletedAt?: null;
  emailVerifiedAt?: null;
};

const newWorld = (): World => ({
  users: [],
  challenges: [],
  outbox: [],
  sessions: [],
});

const matchCh = (c: Challenge, w: ChWhere) =>
  (w.id === undefined || c.id === w.id) &&
  (w.userId === undefined || c.userId === w.userId) &&
  (w.purpose === undefined || c.purpose === w.purpose) &&
  (w.consumedAt === undefined || c.consumedAt === null) &&
  (w.expiresAt === undefined || c.expiresAt > w.expiresAt.gt) &&
  (w.attempts === undefined || c.attempts < w.attempts.lt) &&
  (w.createdAt === undefined || c.createdAt > w.createdAt.gt);

const matchUser = (u: User, w: UserWhere) =>
  (w.id === undefined || u.id === w.id) &&
  (w.email === undefined || u.email === w.email) &&
  (w.deletedAt === undefined || u.deletedAt === null) &&
  (w.emailVerifiedAt === undefined || u.emailVerifiedAt === null);

const buildPrisma = (w: World): PrismaService => {
  const prisma: Record<string, unknown> = {
    user: {
      findUnique: ({ where }: { where: UserWhere }) =>
        Promise.resolve(w.users.find((u) => matchUser(u, where)) ?? null),
      updateMany: ({
        where,
        data,
      }: {
        where: UserWhere;
        data: { emailVerifiedAt: Date };
      }) => {
        let count = 0;
        for (const u of w.users) {
          if (matchUser(u, where)) {
            u.emailVerifiedAt = data.emailVerifiedAt;
            count++;
          }
        }
        return Promise.resolve({ count });
      },
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: {
          passwordHash: string;
          failedLogins: number;
          lockedUntil: Date | null;
        };
      }) => {
        const u = w.users.find((x) => x.id === where.id);
        if (!u) return Promise.reject(new Error('no such user'));
        Object.assign(u, data);
        return Promise.resolve(u);
      },
    },
    authChallenge: {
      findFirst: ({ where }: { where: ChWhere }) => {
        const rows = w.challenges.filter((c) => matchCh(c, where)).reverse(); // later inserts first on ties
        rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return Promise.resolve(rows.length ? rows[0] : null);
      },
      count: ({ where }: { where: ChWhere }) =>
        Promise.resolve(w.challenges.filter((c) => matchCh(c, where)).length),
      updateMany: ({
        where,
        data,
      }: {
        where: ChWhere;
        data: { consumedAt?: Date; attempts?: { increment: number } };
      }) => {
        let count = 0;
        for (const c of w.challenges) {
          if (matchCh(c, where)) {
            if (data.consumedAt) c.consumedAt = data.consumedAt;
            if (data.attempts) c.attempts += data.attempts.increment;
            count++;
          }
        }
        return Promise.resolve({ count });
      },
      create: ({
        data,
      }: {
        data: {
          userId: string;
          purpose: string;
          codeHash: Uint8Array;
          expiresAt: Date;
        };
      }) => {
        const c: Challenge = {
          id: `c${w.challenges.length + 1}`,
          createdAt: new Date(),
          attempts: 0,
          consumedAt: null,
          ...data,
        };
        w.challenges.push(c);
        return Promise.resolve({ id: c.id });
      },
    },
    emailOutbox: {
      create: ({ data }: { data: Outbox }) => {
        if (w.failOutbox) return Promise.reject(new Error('db down'));
        w.outbox.push(data);
        return Promise.resolve({});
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
          if (s.userId === where.userId && s.revokedAt === null)
            Object.assign(s, data);
        }
        return Promise.resolve({ count: 0 });
      },
    },
    $transaction: (arg: unknown) =>
      Array.isArray(arg)
        ? Promise.all(arg as Promise<unknown>[])
        : (arg as (tx: unknown) => Promise<unknown>)(prisma),
  };
  return prisma as unknown as PrismaService;
};

const make = (w: World = newWorld()) => ({
  w,
  service: new ChallengeService(buildPrisma(w), new PasswordService(), config),
});

const addUser = (w: World, over: Partial<User> = {}): User => {
  const u: User = {
    id: 'u1',
    email: 'pat@example.com',
    username: 'pat',
    emailVerifiedAt: null,
    deletedAt: null,
    passwordHash: 'old-hash',
    failedLogins: 0,
    lockedUntil: null,
    ...over,
  };
  w.users.push(u);
  return u;
};

const tokenOf = (o: Outbox) =>
  new URL(o.payload.link as string).searchParams.get('token') ?? '';
const codeOf = (o: Outbox) => o.payload.code as string;
const age = (c: Challenge, ms: number) => {
  c.createdAt = new Date(Date.now() - ms);
};
const errorBody = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    return (e as HttpException).getResponse();
  }
  return 'NO_ERROR';
};
const BAD_LINK = { code: 'INVALID_OR_EXPIRED_LINK' };
const BAD_CODE = { code: 'INVALID_OR_EXPIRED_CODE' };

// ---------------------------------------------------------------- verification link
describe('ChallengeService: email verification', () => {
  it('queues a link, stores only a hash, and builds the URL from PUBLIC_BASE_URL', async () => {
    const { service, w } = make();
    addUser(w);

    expect(await service.issueVerification(target)).toBe('sent');

    expect(w.challenges).toHaveLength(1);
    const c = w.challenges[0];
    expect(c.purpose).toBe('email_verify');
    expect(c.codeHash).toHaveLength(32);
    const ttl = c.expiresAt.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(14.9 * MIN);
    expect(ttl).toBeLessThanOrEqual(15 * MIN);

    const o = w.outbox[0];
    expect(o).toMatchObject({
      userId: 'u1',
      toEmail: 'pat@example.com',
      purpose: 'security',
      type: 'verify',
      priority: 1,
      idempotencyKey: `verify:${c.id}`,
    });
    expect(String(o.payload.link)).toMatch(
      /^https:\/\/app\.example\.com\/verify-email\?uid=u1&token=/,
    );
    expect(tokenOf(o)).toHaveLength(43);
  });

  it('verifies the email once, and only once', async () => {
    const { service, w } = make();
    const u = addUser(w);
    await service.issueVerification(target);
    const token = tokenOf(w.outbox[0]);

    await service.verifyEmail('u1', token);

    expect(u.emailVerifiedAt).not.toBeNull();
    expect(w.challenges[0].consumedAt).not.toBeNull();
    expect(await errorBody(service.verifyEmail('u1', token))).toEqual(BAD_LINK);
  });

  it('rejects a wrong token, an expired link and another user id', async () => {
    const { service, w } = make();
    const u = addUser(w);
    await service.issueVerification(target);
    const token = tokenOf(w.outbox[0]);

    expect(await errorBody(service.verifyEmail('u1', 'x'.repeat(43)))).toEqual(
      BAD_LINK,
    );
    expect(await errorBody(service.verifyEmail('u2', token))).toEqual(BAD_LINK);

    w.challenges[0].expiresAt = new Date(Date.now() - 1000);
    expect(await errorBody(service.verifyEmail('u1', token))).toEqual(BAD_LINK);
    expect(u.emailVerifiedAt).toBeNull();
  });

  it('does not verify a deleted account', async () => {
    const { service, w } = make();
    const u = addUser(w, { deletedAt: new Date() });
    await service.issueVerification(target);

    await service.verifyEmail('u1', tokenOf(w.outbox[0]));

    expect(u.emailVerifiedAt).toBeNull();
  });

  it('enforces the 2-minute cooldown, and a newer link replaces the older one', async () => {
    const { service, w } = make();
    addUser(w);

    expect(await service.issueVerification(target)).toBe('sent');
    expect(await service.issueVerification(target)).toBe('too_soon');
    expect(w.outbox).toHaveLength(1);

    age(w.challenges[0], 3 * MIN);
    expect(await service.issueVerification(target)).toBe('sent');
    expect(w.outbox).toHaveLength(2);

    const [oldToken, newToken] = [tokenOf(w.outbox[0]), tokenOf(w.outbox[1])];
    expect(await errorBody(service.verifyEmail('u1', oldToken))).toEqual(
      BAD_LINK,
    );
    await expect(service.verifyEmail('u1', newToken)).resolves.toBeUndefined();
  });

  it('stops at 20 requests an hour', async () => {
    const { service, w } = make();
    addUser(w);
    for (let i = 0; i < 20; i++) {
      w.challenges.push({
        id: `old${i}`,
        userId: 'u1',
        purpose: 'email_verify',
        codeHash: new Uint8Array(32),
        createdAt: new Date(Date.now() - 10 * MIN),
        expiresAt: new Date(Date.now() - 5 * MIN),
        attempts: 0,
        consumedAt: new Date(),
      });
    }
    expect(await service.issueVerification(target)).toBe('limit');
    expect(w.outbox).toHaveLength(0);
  });

  it('resend: queues for an unverified user, ignores a verified or unknown one', async () => {
    const { service, w } = make();
    addUser(w);
    await service.resendVerification('u1');
    expect(w.outbox).toHaveLength(1);

    const v = make();
    addUser(v.w, { emailVerifiedAt: new Date() });
    await v.service.resendVerification('u1');
    await v.service.resendVerification('nobody');
    expect(v.w.outbox).toHaveLength(0);
  });

  it('resend inside the cooldown answers 429 RESEND_TOO_SOON', async () => {
    const { service, w } = make();
    addUser(w);
    await service.resendVerification('u1');

    let status = 0;
    let body: unknown;
    try {
      await service.resendVerification('u1');
    } catch (e) {
      status = (e as HttpException).getStatus();
      body = (e as HttpException).getResponse();
    }
    expect(status).toBe(429);
    expect(body).toEqual({ code: 'RESEND_TOO_SOON' });
  });
});

// ---------------------------------------------------------------- password reset
describe('ChallengeService: password reset', () => {
  it('queues an 8-character code from the look-alike-free alphabet', async () => {
    const { service, w } = make();
    addUser(w);

    await service.forgotPassword('pat@example.com');

    expect(w.outbox).toHaveLength(1);
    expect(w.outbox[0]).toMatchObject({
      type: 'otp',
      purpose: 'security',
      priority: 1,
    });
    expect(codeOf(w.outbox[0])).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    expect(w.challenges[0].purpose).toBe('password_reset');
  });

  it('queues nothing for an unknown or deleted account, and never throws', async () => {
    const { service, w } = make();
    addUser(w, { id: 'u2', email: 'gone@example.com', deletedAt: new Date() });

    await expect(
      service.forgotPassword('nobody@example.com'),
    ).resolves.toBeUndefined();
    await expect(
      service.forgotPassword('gone@example.com'),
    ).resolves.toBeUndefined();
    expect(w.outbox).toHaveLength(0);

    addUser(w);
    w.failOutbox = true;
    await expect(
      service.forgotPassword('pat@example.com'),
    ).resolves.toBeUndefined();
  });

  it('resets the password, clears the lock and revokes the session', async () => {
    const { service, w } = make();
    const u = addUser(w, {
      failedLogins: 10,
      lockedUntil: new Date(Date.now() + 60 * MIN),
    });
    w.sessions.push({ userId: 'u1', revokedAt: null, revokedReason: null });
    await service.forgotPassword('pat@example.com');

    await service.resetPassword(
      'pat@example.com',
      codeOf(w.outbox[0]),
      NEW_PASSWORD,
    );

    expect(u.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(
      await new PasswordService().verify(u.passwordHash, NEW_PASSWORD),
    ).toBe(true);
    expect(u.failedLogins).toBe(0);
    expect(u.lockedUntil).toBeNull();
    expect(w.sessions[0].revokedReason).toBe('password_changed');
    expect(w.challenges[0].consumedAt).not.toBeNull();
  });

  it('ignores case, spaces and dashes in the code', async () => {
    const { service, w } = make();
    const u = addUser(w);
    await service.forgotPassword('pat@example.com');
    const code = codeOf(w.outbox[0]);

    await service.resetPassword(
      'pat@example.com',
      `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase(),
      NEW_PASSWORD,
    );

    expect(u.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('allows 3 wrong attempts, then kills the code even for the right answer', async () => {
    const { service, w } = make();
    const u = addUser(w);
    await service.forgotPassword('pat@example.com');
    const code = codeOf(w.outbox[0]);

    for (let i = 0; i < 3; i++) {
      expect(
        await errorBody(
          service.resetPassword('pat@example.com', 'AAAAAAAA', NEW_PASSWORD),
        ),
      ).toEqual(BAD_CODE);
    }
    expect(w.challenges[0].attempts).toBe(3);

    expect(
      await errorBody(
        service.resetPassword('pat@example.com', code, NEW_PASSWORD),
      ),
    ).toEqual(BAD_CODE);
    expect(
      await errorBody(
        service.resetPassword('pat@example.com', 'AAAAAAAA', NEW_PASSWORD),
      ),
    ).toEqual(BAD_CODE);
    expect(w.challenges[0].attempts).toBe(3); // never goes past the database limit
    expect(u.passwordHash).toBe('old-hash');
  });

  it('gives the same error for an unknown email, an expired code and a reused code', async () => {
    const { service, w } = make();
    addUser(w);
    await service.forgotPassword('pat@example.com');
    const code = codeOf(w.outbox[0]);

    expect(
      await errorBody(
        service.resetPassword('nobody@example.com', code, NEW_PASSWORD),
      ),
    ).toEqual(BAD_CODE);

    await service.resetPassword('pat@example.com', code, NEW_PASSWORD);
    expect(
      await errorBody(
        service.resetPassword('pat@example.com', code, NEW_PASSWORD),
      ),
    ).toEqual(BAD_CODE);

    age(w.challenges[0], 3 * MIN);
    await service.forgotPassword('pat@example.com');
    w.challenges[1].expiresAt = new Date(Date.now() - 1000);
    expect(
      await errorBody(
        service.resetPassword(
          'pat@example.com',
          codeOf(w.outbox[1]),
          NEW_PASSWORD,
        ),
      ),
    ).toEqual(BAD_CODE);
  });

  it('a newer code replaces the older one', async () => {
    const { service, w } = make();
    addUser(w);
    await service.forgotPassword('pat@example.com');
    age(w.challenges[0], 3 * MIN);
    await service.forgotPassword('pat@example.com');
    const [oldCode, newCode] = [codeOf(w.outbox[0]), codeOf(w.outbox[1])];

    expect(
      await errorBody(
        service.resetPassword('pat@example.com', oldCode, NEW_PASSWORD),
      ),
    ).toEqual(BAD_CODE);
    await expect(
      service.resetPassword('pat@example.com', newCode, NEW_PASSWORD),
    ).resolves.toBeUndefined();
  });
});
