import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RecaptchaAction, RecaptchaService } from './recaptcha.service';

export const RECAPTCHA_ACTION = 'recaptcha_action';
export const Recaptcha = (action: RecaptchaAction) =>
  SetMetadata(RECAPTCHA_ACTION, action);

@Injectable()
export class RecaptchaGuard implements CanActivate {
  private readonly log = new Logger(RecaptchaGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly recaptcha: RecaptchaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const action = this.reflector.get<RecaptchaAction | undefined>(
      RECAPTCHA_ACTION,
      ctx.getHandler(),
    );
    if (!action) return true;

    const req = ctx.switchToHttp().getRequest<Request>();
    const result = await this.recaptcha.assess(
      req.header('x-recaptcha-token'),
      action,
    );

    if (result === 'pass') return true;
    if (result === 'unreachable') {
      if (action === 'login') {
        this.log.warn('reCAPTCHA unreachable: sign in allowed (M7)');
        return true; // M7: sign in allowed, lockout still applies
      }
      throw new ServiceUnavailableException({ code: 'RECAPTCHA_UNAVAILABLE' }); // M7: sign up blocked
    }
    throw new ForbiddenException({ code: 'RECAPTCHA_FAILED' });
  }
}
