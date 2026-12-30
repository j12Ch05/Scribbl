import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CryptoService } from '../common/crypto/crypto.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { sameBytes, sha256 } from './auth.util';
import type { AccessPayload } from './auth.types';
import { ChallengeService } from './challenge.service';

const SECRET = 'a'.repeat(40);
const TOKEN = 'old-token-value';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const UNAUTH = { code: 'UNAUTHENTICATED' };

type Row = {
  id: string;
  userId: string;
  refreshHash: Uint8Array;
  prevRefreshHash: Uint8Array | null;
  rotatedAt: Date | null;
  revokedAt: Date | null;
  revokedReason: string | null;
  expiresAt: Date;
  lastUsedAt: Date;
  userDeletedAt: Date | null;
};
type UpdateData = Partial<
  Pick<
    Row,
    | 'prevRefreshHash'
    | 'refreshHash'
    | 'rotatedAt'
    | 'lastUsedAt'
    | 'expiresAt'
    | 'revokedAt'
    | 'revokedReason'
  >
>;
type Where = {
  id?: string;
  refreshHash?: Uint8Array;
  revokedAt?: null;
  OR?: { refreshHash?: Uint8Array; prevRefreshHash?: Uint8Array }[];
};
type World = { rows: Row[]; beforeCas?: (r: Row) => void };

const mkRow = (over: Partial<Row> = {}): Row => ({
  id: 's1',
  userId: 'u1',
  refreshHash: sha256(TOKEN),
  prevRefreshHash: null,
  rotatedAt: null,
  revokedAt: null,
  revokedReason: null,
  expiresAt: new Date(Date.now() + HOUR),
  lastUsedAt: new Date(0),
  userDeletedAt: null,
  ...over,
});

const buildPrisma = (w: World): PrismaService => {
  const matches = (r: Row, h: Uint8Array) =>
    sameBytes(r.refreshHash, h) ||
    (r.prevRefreshHash !== null && sameBytes(r.prevRefreshHash, h));
  const hashOf = (where: Where): Uint8Array =>
    (where.OR ?? [])
      .flatMap((o) => [o.refreshHash, o.prevRefreshHash])
      .filter((x): x is Uint8Array => !!x)[0];

  const prisma = {
    session: {
      findFirst: ({ where }: { where: Where }) => {
        const h = hashOf(where);
        const r = w.rows.find((x) => matches(x, h));
        return Promise.resolve(
          r ? { ...r, user: { deletedAt: r.userDeletedAt } } : null,
        );
      },
      findUnique: ({ where }: { where: { id: string } }) =>
        Promise.resolve(w.rows.find((r) => r.id === where.id) ?? null),
      updateMany: ({ where, data }: { where: Where; data: UpdateData }) => {
        let count = 0;
        if (where.OR) {
          // logout: revoke whichever active session owns the token
          const h = hashOf(where);
          for (const r of w.rows) {
            if (r.revokedAt === null && matches(r, h)) {
              Object.assign(r, data);
              count++;
            }
          }
        } else {
          // rotation: compare-and-swap on the current hash
          const target = w.rows.find((r) => r.id === where.id);
          if (target) w.beforeCas?.(target); // another request may get in first
          if (
            target &&
            where.refreshHash &&
            sameBytes(target.refreshHash, where.refreshHash) &&
            target.revokedAt === null
          ) {
            Object.assign(target, data);
            count = 1;
          }
        }
        return Promise.resolve({ count });
      },
    },
  };
  return prisma as unknown as PrismaService;
};

const make = (rows: Row[] = [mkRow()]) => {
  const w: World = { rows };
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { algorithm: 'HS256', expiresIn: 1800 },
  });
  const service = new AuthService(
    buildPrisma(w),
    {} as unknown as CryptoService,
    {} as unknown as PasswordService,
    jwt,
    {} as unknown as ChallengeService,
  );
  return { service, w, jwt };
};

const errorBody = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    return (e as UnauthorizedException).getResponse();
  }
  return 'NO_ERROR';
};

describe('AuthService.refresh', () => {
  it('rotates the current token and returns a new pair', async () => {
    const { service, w, jwt } = make();
    const before = Date.now();

    const r = await service.refresh(TOKEN);
    const next = r.refreshToken ?? '';
    const row = w.rows[0];

    expect(next).toHaveLength(43);
    expect(sameBytes(row.refreshHash, sha256(next))).toBe(true);
    expect(
      row.prevRefreshHash && sameBytes(row.prevRefreshHash, sha256(TOKEN)),
    ).toBe(true);
    expect(row.rotatedAt).not.toBeNull();
    expect(row.lastUsedAt.getTime()).toBeGreaterThanOrEqual(before);
    const left = row.expiresAt.getTime() - Date.now();
    expect(left).toBeGreaterThan(59.9 * DAY);
    expect(left).toBeLessThanOrEqual(60 * DAY);

    const payload = await jwt.verifyAsync<AccessPayload>(r.accessToken);
    expect(payload).toMatchObject({ sub: 'u1', sid: 's1' });
  });

  it('rejects a missing or unknown token', async () => {
    const { service } = make();
    expect(await errorBody(service.refresh(undefined))).toEqual(UNAUTH);
    expect(await errorBody(service.refresh('never-issued'))).toEqual(UNAUTH);
  });

  it('accepts the previous token within 10 s without rotating again', async () => {
    const current = sha256('newer-token');
    const { service, w } = make([
      mkRow({
        refreshHash: current,
        prevRefreshHash: sha256(TOKEN),
        rotatedAt: new Date(Date.now() - 2000),
      }),
    ]);

    const r = await service.refresh(TOKEN);

    expect(r.refreshToken).toBeNull(); // the browser already holds the new cookie
    expect(r.accessToken).toBeTruthy();
    expect(sameBytes(w.rows[0].refreshHash, current)).toBe(true);
  });

  it('rejects the previous token after 10 s, without revoking the session', async () => {
    const { service, w } = make([
      mkRow({
        refreshHash: sha256('newer-token'),
        prevRefreshHash: sha256(TOKEN),
        rotatedAt: new Date(Date.now() - 11_000),
      }),
    ]);

    expect(await errorBody(service.refresh(TOKEN))).toEqual(UNAUTH);
    expect(w.rows[0].revokedAt).toBeNull();
  });

  it('forgets a token that is two rotations old, even inside the window', async () => {
    const { service } = make();
    const a = await service.refresh(TOKEN);
    const b = await service.refresh(a.refreshToken ?? '');

    expect(b.refreshToken).not.toBeNull();
    expect(await errorBody(service.refresh(TOKEN))).toEqual(UNAUTH);
    const again = await service.refresh(a.refreshToken ?? ''); // one rotation old, inside the window
    expect(again.refreshToken).toBeNull();
  });

  it('handles a race: another tab rotates between lookup and update', async () => {
    const { service, w } = make();
    w.beforeCas = (r) => {
      w.beforeCas = undefined;
      r.prevRefreshHash = r.refreshHash;
      r.refreshHash = sha256('rotated-by-tab-2');
      r.rotatedAt = new Date();
    };

    const r = await service.refresh(TOKEN);

    expect(r.refreshToken).toBeNull();
    expect(sameBytes(w.rows[0].refreshHash, sha256('rotated-by-tab-2'))).toBe(
      true,
    );
  });

  it('rejects when the race winner rotated more than 10 s ago', async () => {
    const { service, w } = make();
    w.beforeCas = (r) => {
      w.beforeCas = undefined;
      r.prevRefreshHash = r.refreshHash;
      r.refreshHash = sha256('rotated-by-tab-2');
      r.rotatedAt = new Date(Date.now() - 20_000);
    };

    expect(await errorBody(service.refresh(TOKEN))).toEqual(UNAUTH);
  });

  it('says SIGNED_OUT_ELSEWHERE for a session replaced by a newer sign-in', async () => {
    const { service } = make([
      mkRow({ revokedAt: new Date(), revokedReason: 'replaced_by_new_login' }),
    ]);
    expect(await errorBody(service.refresh(TOKEN))).toEqual({
      code: 'SIGNED_OUT_ELSEWHERE',
    });
  });

  it('gives the plain code for other revocations, expired sessions and deleted users', async () => {
    const cases = [
      mkRow({ revokedAt: new Date(), revokedReason: 'signed_out' }),
      mkRow({ revokedAt: new Date(), revokedReason: 'locked' }),
      mkRow({ expiresAt: new Date(Date.now() - 1000) }),
      mkRow({ userDeletedAt: new Date() }),
    ];
    for (const row of cases) {
      const { service } = make([row]);
      expect(await errorBody(service.refresh(TOKEN))).toEqual(UNAUTH);
    }
  });
});

describe('AuthService.logout', () => {
  it('revokes the session found through the current token', async () => {
    const { service, w } = make();
    await service.logout(TOKEN);
    expect(w.rows[0].revokedAt).not.toBeNull();
    expect(w.rows[0].revokedReason).toBe('signed_out');
  });

  it('also works with the previous token', async () => {
    const { service, w } = make([
      mkRow({
        refreshHash: sha256('newer-token'),
        prevRefreshHash: sha256(TOKEN),
      }),
    ]);
    await service.logout(TOKEN);
    expect(w.rows[0].revokedReason).toBe('signed_out');
  });

  it('is harmless without a token or with an unknown one', async () => {
    const { service, w } = make();
    await expect(service.logout(undefined)).resolves.toBeUndefined();
    await expect(service.logout('never-issued')).resolves.toBeUndefined();
    expect(w.rows[0].revokedAt).toBeNull();
  });

  it('leaves an already revoked session as it was', async () => {
    const when = new Date(Date.now() - HOUR);
    const { service, w } = make([
      mkRow({ revokedAt: when, revokedReason: 'locked' }),
    ]);
    await service.logout(TOKEN);
    expect(w.rows[0].revokedAt).toBe(when);
    expect(w.rows[0].revokedReason).toBe('locked');
  });
});
