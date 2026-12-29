import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../common/prisma/prisma.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { ACCESS_COOKIE } from './cookies';
import type { AuthedRequest } from './auth.types';

const SECRET = 'a'.repeat(40);
const HOUR = 3_600_000;
const jwt = new JwtService({
  secret: SECRET,
  signOptions: { algorithm: 'HS256', expiresIn: 1800 },
});

type Row = {
  userId: string;
  revokedAt: Date | null;
  revokedReason: string | null;
  expiresAt: Date;
  user: { deletedAt: Date | null; emailVerifiedAt: Date | null };
};
const row = (over: Partial<Row> = {}): Row => ({
  userId: 'u1',
  revokedAt: null,
  revokedReason: null,
  expiresAt: new Date(Date.now() + HOUR),
  user: { deletedAt: null, emailVerifiedAt: null },
  ...over,
});

const guardFor = (r: Row | null) =>
  new JwtAuthGuard(jwt, {
    session: { findUnique: () => Promise.resolve(r) },
  } as unknown as PrismaService);

const ctxFor = (req: Partial<AuthedRequest>) =>
  ({
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;

const withToken = (token?: string) =>
  ({
    cookies: token ? { [ACCESS_COOKIE]: token } : {},
  }) as unknown as Partial<AuthedRequest>;

const tokenFor = () => jwt.signAsync({ sub: 'u1', sid: 's1' });

const errorBody = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    return (e as UnauthorizedException).getResponse();
  }
  return 'NO_ERROR';
};
const UNAUTH = { code: 'UNAUTHENTICATED' };

describe('JwtAuthGuard', () => {
  it('lets a valid token with an active session through and sets req.auth', async () => {
    const req = withToken(await tokenFor()) as AuthedRequest;
    const ok = await guardFor(
      row({ user: { deletedAt: null, emailVerifiedAt: new Date() } }),
    ).canActivate(ctxFor(req));
    expect(ok).toBe(true);
    expect(req.auth).toEqual({
      userId: 'u1',
      sessionId: 's1',
      emailVerified: true,
    });
  });

  it('rejects a missing cookie', async () => {
    expect(
      await errorBody(guardFor(row()).canActivate(ctxFor(withToken()))),
    ).toEqual(UNAUTH);
  });

  it('rejects garbage, a token signed with another secret, and an expired token', async () => {
    const other = new JwtService({ secret: 'b'.repeat(40) });
    const forged = await other.signAsync({ sub: 'u1', sid: 's1' });
    const expired = await jwt.signAsync(
      { sub: 'u1', sid: 's1' },
      { expiresIn: -10 },
    );

    for (const t of ['not-a-jwt', forged, expired]) {
      expect(
        await errorBody(guardFor(row()).canActivate(ctxFor(withToken(t)))),
      ).toEqual(UNAUTH);
    }
  });

  it('rejects a session that does not exist or belongs to someone else', async () => {
    const t = await tokenFor();
    expect(
      await errorBody(guardFor(null).canActivate(ctxFor(withToken(t)))),
    ).toEqual(UNAUTH);
    expect(
      await errorBody(
        guardFor(row({ userId: 'u2' })).canActivate(ctxFor(withToken(t))),
      ),
    ).toEqual(UNAUTH);
  });

  it('says SIGNED_OUT_ELSEWHERE when a newer sign-in replaced the session', async () => {
    const t = await tokenFor();
    const g = guardFor(
      row({ revokedAt: new Date(), revokedReason: 'replaced_by_new_login' }),
    );
    expect(await errorBody(g.canActivate(ctxFor(withToken(t))))).toEqual({
      code: 'SIGNED_OUT_ELSEWHERE',
    });
  });

  it('gives the plain code for any other revocation', async () => {
    const t = await tokenFor();
    for (const reason of ['signed_out', 'locked', 'password_changed']) {
      const g = guardFor(row({ revokedAt: new Date(), revokedReason: reason }));
      expect(await errorBody(g.canActivate(ctxFor(withToken(t))))).toEqual(
        UNAUTH,
      );
    }
  });

  it('rejects an expired session and a deleted user', async () => {
    const t = await tokenFor();
    const old = guardFor(row({ expiresAt: new Date(Date.now() - 1000) }));
    const gone = guardFor(
      row({ user: { deletedAt: new Date(), emailVerifiedAt: null } }),
    );
    expect(await errorBody(old.canActivate(ctxFor(withToken(t))))).toEqual(
      UNAUTH,
    );
    expect(await errorBody(gone.canActivate(ctxFor(withToken(t))))).toEqual(
      UNAUTH,
    );
  });
});
