import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { RecaptchaGuard } from './recaptcha.guard';
import type {
  RecaptchaAction,
  RecaptchaResult,
  RecaptchaService,
} from './recaptcha.service';

function guard(action: RecaptchaAction | undefined, result: RecaptchaResult) {
  const reflector = { get: () => action } as unknown as Reflector;
  const recaptcha = {
    assess: () => Promise.resolve(result),
  } as unknown as RecaptchaService;
  return new RecaptchaGuard(reflector, recaptcha);
}

const context = {
  getHandler: () => () => undefined,
  switchToHttp: () => ({ getRequest: () => ({ header: () => 'token' }) }),
} as unknown as ExecutionContext;

describe('RecaptchaGuard (policy M7)', () => {
  it('lets an undecorated route through', async () => {
    await expect(guard(undefined, 'fail').canActivate(context)).resolves.toBe(
      true,
    );
  });

  it('allows sign up when the check passes', async () => {
    await expect(guard('signup', 'pass').canActivate(context)).resolves.toBe(
      true,
    );
  });

  it('rejects sign up when the check fails', async () => {
    await expect(
      guard('signup', 'fail').canActivate(context),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks sign up when reCAPTCHA is unreachable', async () => {
    await expect(
      guard('signup', 'unreachable').canActivate(context),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('allows sign in when reCAPTCHA is unreachable', async () => {
    await expect(
      guard('login', 'unreachable').canActivate(context),
    ).resolves.toBe(true);
  });

  it('rejects sign in when the check fails', async () => {
    await expect(
      guard('login', 'fail').canActivate(context),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
