import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthedRequest } from '../auth/auth.types';

export type AuthUser = { userId: string };

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const userId = req.auth?.userId;
    if (!userId) throw new UnauthorizedException({ code: 'UNAUTHENTICATED' });
    return { userId };
  },
);
