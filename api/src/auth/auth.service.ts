import {
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import { CryptoService } from '../common/crypto/crypto.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { PasswordService } from './password.service';
import { SignUpDto } from './dto/sign-up.dto';
import { LoginDto } from './dto/login.dto';
import { isUniqueViolation, sha256, sameBytes } from './auth.util';
import type { ClientMeta } from './auth.types';
import { ChallengeService } from './challenge.service';

const MAX_FAILED_LOGINS = 10;
const LOCK_MS = 24 * 60 * 60 * 1000;
const REFRESH_TTL_MS = 60 * 24 * 60 * 60 * 1000;
const GRACE_MS = 10_000;

export type LoginResult = {
  accessToken: string;
  refreshToken: string;
  user: { handle: string; emailVerified: boolean };
};
export type RefreshResult = {
  accessToken: string;
  refreshToken: string | null;
};
export const TOS_VERSION = '2026-12-29'; // bump when the terms change
export const SIGNUP_REPLY = {
  message: 'If the details are valid, check your email to verify your account.',
};

const LANG_ID = { en: 1, fr: 2, ar: 3 } as const; // seed order in schema.sql
const revokedError = (reason: string | null) =>
  new UnauthorizedException({
    code:
      reason === 'replaced_by_new_login'
        ? 'SIGNED_OUT_ELSEWHERE'
        : 'UNAUTHENTICATED',
  });

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly log = new Logger(AuthService.name);
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
    private readonly challenges: ChallengeService,
  ) {}

  /** A real hash with our parameters, used so unknown emails take as long as known ones. */
  async onModuleInit() {
    this.dummyHash = await this.passwords.hash(randomBytes(16).toString('hex'));
  }

  async signUp(dto: SignUpDto, ip: string) {
    // Always hash first so a duplicate email takes as long as a new one (no timing leak).
    const passwordHash = await this.passwords.hash(dto.password);

    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });
    if (existing) {
      this.log.log(`signup duplicate ip=${ip}`);
      return SIGNUP_REPLY;
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          username: dto.handle,
          email: dto.email,
          firstNameEnc: this.crypto.encryptField(
            'us_first_name_enc',
            dto.firstName,
          )!,
          lastNameEnc: this.crypto.encryptField(
            'us_last_name_enc',
            dto.lastName,
          )!,
          birthDateEnc: this.crypto.encryptField(
            'us_birth_date_enc',
            dto.birthDate,
          )!,
          phoneEnc: this.crypto.encryptField('us_phone_enc', dto.phone || null),
          addressEnc: this.crypto.encryptField(
            'us_address_enc',
            dto.address || null,
          ),
          passwordHash,
          tosVersion: TOS_VERSION,
          tosAcceptedAt: new Date(),
          settings: {
            create: {
              themeTypeId: 1,
              languageTypeId: LANG_ID[dto.language ?? 'en'],
              timezone: dto.timezone ?? 'UTC',
            },
          },
        },
        select: { id: true },
      });
      this.log.log(`signup ok user=${user.id} ip=${ip}`);
      try {
        await this.challenges.issueVerification({
          id: user.id,
          email: dto.email,
          handle: dto.handle,
        });
      } catch (e) {
        // The account exists; the user can use "resend". Do not fail the sign-up.
        this.log.error(
          `verification email not queued user=${user.id}: ${(e as Error).message}`,
        );
      }
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return SIGNUP_REPLY; // two sign-ups raced on the same email
      throw e;
    }
    return SIGNUP_REPLY;
  }

  async login(dto: LoginDto, meta: ClientMeta): Promise<LoginResult> {
    const now = new Date();
    const found = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    const user = found && !found.deletedAt ? found : null;

    // Always verify something, so timing does not reveal whether the email exists.
    const passwordOk = await this.passwords.verify(
      user?.passwordHash ?? this.dummyHash,
      dto.password,
    );
    const fail = () =>
      new UnauthorizedException({ code: 'INVALID_CREDENTIALS' });

    if (!user) {
      this.log.warn(`login failed unknown ip=${meta.ip}`);
      throw fail();
    }
    if (user.lockedUntil && user.lockedUntil > now) {
      this.log.warn(`login blocked (locked) user=${user.id} ip=${meta.ip}`);
      throw fail();
    }
    if (!passwordOk) {
      await this.recordFailure(user, now, meta.ip);
      throw fail();
    }

    const refreshToken = randomBytes(32).toString('base64url');
    const sessionId = await this.createSession(
      user.id,
      sha256(refreshToken),
      meta,
      now,
    );
    const accessToken = await this.signAccess(user.id, sessionId);
    this.log.log(`login ok user=${user.id} ip=${meta.ip}`);

    return {
      accessToken,
      refreshToken,
      user: {
        handle: user.username,
        emailVerified: user.emailVerifiedAt !== null,
      },
    };
  }

  async me(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { username: true, emailVerifiedAt: true },
    });
    return { handle: u.username, emailVerified: u.emailVerifiedAt !== null };
  }

  private async recordFailure(
    user: { id: string; lockedUntil: Date | null },
    now: Date,
    ip: string | null,
  ) {
    // A lock that has expired starts a fresh count.
    const expired = user.lockedUntil !== null && user.lockedUntil <= now;
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: expired
        ? { failedLogins: 1, lockedUntil: null }
        : { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    this.log.warn(
      `login failed user=${user.id} count=${updated.failedLogins} ip=${ip}`,
    );

    if (updated.failedLogins >= MAX_FAILED_LOGINS) {
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: user.id },
          data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
        }),
        this.prisma.session.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'locked' },
        }),
      ]);
      this.log.warn(`account locked user=${user.id} ip=${ip}`);
      // TODO(step 35): enqueue the 'account locked' security email (priority 1).
    }
  }

  private async createSession(
    userId: string,
    refreshHash: Uint8Array<ArrayBuffer>,
    meta: ClientMeta,
    now: Date,
  ): Promise<string> {
    const run = () =>
      this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { failedLogins: 0, lockedUntil: null },
        });
        await tx.session.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'replaced_by_new_login' },
        });
        const s = await tx.session.create({
          data: {
            userId,
            refreshHash,
            expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
            userAgent: meta.userAgent,
            ip: meta.ip,
          },
          select: { id: true },
        });
        return s.id;
      });

    try {
      return await run();
    } catch (e) {
      // Two simultaneous sign-ins can both reach the insert; the unique index lets one win. Retry once.
      if (isUniqueViolation(e)) return run();
      throw e;
    }
  }
  async refresh(token: string | undefined): Promise<RefreshResult> {
    const unauth = () => new UnauthorizedException({ code: 'UNAUTHENTICATED' });
    if (!token) throw unauth();

    const now = new Date();
    const hash = sha256(token);
    const session = await this.prisma.session.findFirst({
      where: { OR: [{ refreshHash: hash }, { prevRefreshHash: hash }] },
      select: {
        id: true,
        userId: true,
        refreshHash: true,
        rotatedAt: true,
        revokedAt: true,
        revokedReason: true,
        expiresAt: true,
        user: { select: { deletedAt: true } },
      },
    });
    if (!session) throw unauth();
    if (session.revokedAt) throw revokedError(session.revokedReason);
    if (session.expiresAt <= now || session.user.deletedAt) throw unauth();

    const withinGrace = (rotatedAt: Date | null) =>
      rotatedAt !== null && now.getTime() - rotatedAt.getTime() <= GRACE_MS;

    if (sameBytes(session.refreshHash, hash)) {
      // The current token: rotate. The WHERE makes this a compare-and-swap, so only one request wins.
      const next = randomBytes(32).toString('base64url');
      const won = await this.prisma.session.updateMany({
        where: { id: session.id, refreshHash: hash, revokedAt: null },
        data: {
          prevRefreshHash: hash,
          refreshHash: sha256(next),
          rotatedAt: now,
          lastUsedAt: now,
          expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
        },
      });
      if (won.count === 1) {
        return {
          accessToken: await this.signAccess(session.userId, session.id),
          refreshToken: next,
        };
      }
      // Another tab rotated a moment ago. Fall through to the grace check against the fresh row.
      const again = await this.prisma.session.findUnique({
        where: { id: session.id },
        select: { prevRefreshHash: true, rotatedAt: true, revokedAt: true },
      });
      const ok =
        again &&
        !again.revokedAt &&
        again.prevRefreshHash &&
        sameBytes(again.prevRefreshHash, hash) &&
        withinGrace(again.rotatedAt);
      if (!ok) throw unauth();
      return {
        accessToken: await this.signAccess(session.userId, session.id),
        refreshToken: null,
      };
    }

    // The previous token: only valid for 10 s after the rotation. No new refresh token is issued,
    // because the browser already holds the new one from the first tab's response.
    if (!withinGrace(session.rotatedAt)) throw unauth();
    return {
      accessToken: await this.signAccess(session.userId, session.id),
      refreshToken: null,
    };
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const hash = sha256(token);
    await this.prisma.session.updateMany({
      where: {
        OR: [{ refreshHash: hash }, { prevRefreshHash: hash }],
        revokedAt: null,
      },
      data: { revokedAt: new Date(), revokedReason: 'signed_out' },
    });
  }

  private signAccess(userId: string, sessionId: string): Promise<string> {
    return this.jwt.signAsync({ sub: userId, sid: sessionId });
  }
}
