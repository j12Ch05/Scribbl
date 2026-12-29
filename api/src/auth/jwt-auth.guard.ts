import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../common/prisma/prisma.service';
import { ACCESS_COOKIE } from './cookies';
import type { AccessPayload, AuthedRequest } from './auth.types';

const unauthenticated = () =>
  new UnauthorizedException({ code: 'UNAUTHENTICATED' });

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const cookies = req.cookies as
      Record<string, string | undefined> | undefined;
    const token = cookies?.[ACCESS_COOKIE];
    if (!token) throw unauthenticated();

    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token, {
        algorithms: ['HS256'],
      });
    } catch {
      throw unauthenticated();
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      select: {
        userId: true,
        revokedAt: true,
        revokedReason: true,
        expiresAt: true,
        user: { select: { deletedAt: true, emailVerifiedAt: true } },
      },
    });
    if (!session || session.userId !== payload.sub) throw unauthenticated();
    if (session.revokedAt) {
      throw new UnauthorizedException({
        code:
          session.revokedReason === 'replaced_by_new_login'
            ? 'SIGNED_OUT_ELSEWHERE'
            : 'UNAUTHENTICATED',
      });
    }
    if (session.expiresAt <= new Date() || session.user.deletedAt)
      throw unauthenticated();

    req.auth = {
      userId: payload.sub,
      sessionId: payload.sid,
      emailVerified: session.user.emailVerifiedAt !== null,
    };
    return true;
  }
}
