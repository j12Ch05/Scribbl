import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { RecaptchaGuard, Recaptcha } from '../common/recaptcha/recaptcha.guard';
import { AuthService } from './auth.service';
import { SignUpDto } from './dto/sign-up.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import {
  clearAuthCookies,
  readCookie,
  REFRESH_COOKIE,
  setAccessCookie,
  setAuthCookies,
} from './cookies';
import { validIp } from './auth.util';
import type { AuthedRequest } from './auth.types';
import { ChallengeService } from './challenge.service';
import {
  ForgotPasswordDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/recovery.dto';

const FORGOT_REPLY = {
  message: 'If an account exists for that address, we sent a code.',
};
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly challenges: ChallengeService,
  ) {}

  @Post('signup')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } }) // 5 per hour per IP
  @UseGuards(RecaptchaGuard)
  @Recaptcha('signup')
  signUp(@Body() dto: SignUpDto, @Req() req: Request) {
    return this.auth.signUp(dto, req.ip ?? 'unknown');
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 600_000 } }) // 10 per 10 minutes per IP
  @UseGuards(RecaptchaGuard)
  @Recaptcha('login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto, {
      ip: validIp(req.ip),
      userAgent: req.get('user-agent')?.slice(0, 300) ?? null,
    });
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return result.user;
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: AuthedRequest) {
    return this.auth.me(req.auth.userId);
  }

  @Post('refresh')
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: 600_000 } })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.auth.refresh(readCookie(req, REFRESH_COOKIE));
    if (r.refreshToken) setAuthCookies(res, r.accessToken, r.refreshToken);
    else setAccessCookie(res, r.accessToken);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readCookie(req, REFRESH_COOKIE));
    clearAuthCookies(res);
  }
  @Post('verify-email')
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    await this.challenges.verifyEmail(dto.userId, dto.token);
  }

  @Post('resend-verification')
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @UseGuards(JwtAuthGuard)
  async resendVerification(@Req() req: AuthedRequest) {
    await this.challenges.resendVerification(req.auth.userId);
  }

  @Post('forgot-password')
  @HttpCode(202)
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @UseGuards(RecaptchaGuard)
  @Recaptcha('forgot_password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    // Answer at once, whether or not the account exists, so response time reveals nothing.
    void this.challenges.forgotPassword(dto.email);
    return FORGOT_REPLY;
  }

  @Post('reset-password')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.challenges.resetPassword(dto.email, dto.code, dto.newPassword);
  }
}
