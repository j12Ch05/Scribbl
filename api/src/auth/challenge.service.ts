import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { PasswordService } from './password.service';

const TTL_MS = 15 * 60 * 1000;
const COOLDOWN_MS = 2 * 60 * 1000;
const HOURLY_LIMIT = 20;
const MAX_ATTEMPTS = 3;
const OTP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0 O 1 I L
const OTP_LENGTH = 8;

type Purpose = 'email_verify' | 'password_reset';
export type Target = { id: string; email: string; handle: string };
export type IssueResult = 'sent' | 'too_soon' | 'limit';

const newOtp = () =>
  Array.from(
    { length: OTP_LENGTH },
    () => OTP_ALPHABET[randomInt(OTP_ALPHABET.length)],
  ).join('');
const normalizeCode = (code: string) =>
  code.toUpperCase().replace(/[^A-Z0-9]/g, '');

@Injectable()
export class ChallengeService {
  private readonly log = new Logger(ChallengeService.name);
  private readonly key: Buffer;
  private readonly baseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    config: ConfigService,
  ) {
    const secret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.key = createHmac('sha256', secret)
      .update('scribbl:challenge:v1')
      .digest();
    this.baseUrl = config
      .getOrThrow<string>('PUBLIC_BASE_URL')
      .replace(/\/+$/, '');
  }

  // ---------------------------------------------------------------- email verification
  issueVerification(user: Target): Promise<IssueResult> {
    return this.issue('email_verify', user);
  }

  async resendVerification(userId: string): Promise<void> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, username: true, emailVerifiedAt: true },
    });
    if (!u || u.emailVerifiedAt) return;

    const r = await this.issue('email_verify', {
      id: userId,
      email: u.email,
      handle: u.username,
    });
    if (r === 'too_soon')
      throw new HttpException(
        { code: 'RESEND_TOO_SOON' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    if (r === 'limit')
      throw new HttpException(
        { code: 'RESEND_LIMIT' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
  }

  async verifyEmail(userId: string, token: string): Promise<void> {
    const bad = () =>
      new BadRequestException({ code: 'INVALID_OR_EXPIRED_LINK' });
    const now = new Date();

    const c = await this.prisma.authChallenge.findFirst({
      where: {
        userId,
        purpose: 'email_verify',
        consumedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true },
    });
    if (!c || !this.same(c.codeHash, this.hash(userId, 'email_verify', token)))
      throw bad();

    // Claim the link atomically so it can only ever be used once.
    const claimed = await this.prisma.authChallenge.updateMany({
      where: { id: c.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) throw bad();

    await this.prisma.user.updateMany({
      where: { id: userId, deletedAt: null, emailVerifiedAt: null },
      data: { emailVerifiedAt: now },
    });
  }

  // ---------------------------------------------------------------- password reset
  /** Never throws and never says whether the account exists. */
  async forgotPassword(email: string): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true, username: true, deletedAt: true },
      });
      if (!user || user.deletedAt) return;
      const r = await this.issue('password_reset', {
        id: user.id,
        email,
        handle: user.username,
      });
      this.log.log(`forgot-password user=${user.id} result=${r}`);
    } catch (e) {
      this.log.error(`forgot-password failed: ${(e as Error).message}`);
    }
  }

  async resetPassword(
    email: string,
    code: string,
    newPassword: string,
  ): Promise<void> {
    const bad = () =>
      new BadRequestException({ code: 'INVALID_OR_EXPIRED_CODE' });
    const newHash = await this.passwords.hash(newPassword); // always, so timing is the same either way
    const now = new Date();

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, deletedAt: true },
    });
    if (!user || user.deletedAt) throw bad();

    const c = await this.prisma.authChallenge.findFirst({
      where: {
        userId: user.id,
        purpose: 'password_reset',
        consumedAt: null,
        expiresAt: { gt: now },
        attempts: { lt: MAX_ATTEMPTS },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true },
    });
    if (!c) throw bad();

    if (
      !this.same(
        c.codeHash,
        this.hash(user.id, 'password_reset', normalizeCode(code)),
      )
    ) {
      await this.prisma.authChallenge.updateMany({
        where: { id: c.id, attempts: { lt: MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } },
      });
      throw bad();
    }

    const claimed = await this.prisma.authChallenge.updateMany({
      where: {
        id: c.id,
        consumedAt: null,
        attempts: { lt: MAX_ATTEMPTS },
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) throw bad();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash, failedLogins: 0, lockedUntil: null },
      }),
      this.prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'password_changed' },
      }),
    ]);
    this.log.log(`password reset user=${user.id}`);
    // TODO(step 35): queue a 'password changed' notice email.
  }

  // ---------------------------------------------------------------- shared
  private async issue(purpose: Purpose, user: Target): Promise<IssueResult> {
    const now = new Date();
    const [latest, lastHour] = await Promise.all([
      this.prisma.authChallenge.findFirst({
        where: { userId: user.id, purpose },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.authChallenge.count({
        where: {
          userId: user.id,
          purpose,
          createdAt: { gt: new Date(now.getTime() - 3_600_000) },
        },
      }),
    ]);
    if (latest && now.getTime() - latest.createdAt.getTime() < COOLDOWN_MS)
      return 'too_soon';
    if (lastHour >= HOURLY_LIMIT) return 'limit';

    const verify = purpose === 'email_verify';
    const secret = verify ? randomBytes(32).toString('base64url') : newOtp();
    const expiresAt = new Date(now.getTime() + TTL_MS);
    const type = verify ? 'verify' : 'otp';
    const payload = verify
      ? {
          handle: user.handle,
          link: `${this.baseUrl}/verify-email?uid=${user.id}&token=${secret}`,
          expiresAt: expiresAt.toISOString(),
        }
      : {
          handle: user.handle,
          code: secret,
          expiresAt: expiresAt.toISOString(),
        };

    await this.prisma.$transaction(async (tx) => {
      // Only the newest challenge of a kind may work.
      await tx.authChallenge.updateMany({
        where: { userId: user.id, purpose, consumedAt: null },
        data: { consumedAt: now },
      });
      const c = await tx.authChallenge.create({
        data: {
          userId: user.id,
          purpose,
          codeHash: this.hash(user.id, purpose, secret),
          expiresAt,
        },
        select: { id: true },
      });
      await tx.emailOutbox.create({
        data: {
          userId: user.id,
          toEmail: user.email,
          purpose: 'security',
          type,
          priority: 1,
          idempotencyKey: `${type}:${c.id}`,
          payload,
        },
      });
    });
    return 'sent';
  }

  private hash(
    userId: string,
    purpose: Purpose,
    secret: string,
  ): Uint8Array<ArrayBuffer> {
    return new Uint8Array(
      createHmac('sha256', this.key)
        .update(`${userId}:${purpose}:${secret}`)
        .digest(),
    );
  }

  private same(a: Uint8Array, b: Uint8Array): boolean {
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
