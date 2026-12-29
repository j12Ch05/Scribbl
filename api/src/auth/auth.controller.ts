import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { RecaptchaGuard, Recaptcha } from '../common/recaptcha/recaptcha.guard';
import { AuthService } from './auth.service';
import { SignUpDto } from './dto/sign-up.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } }) // 5 per hour per IP
  @UseGuards(RecaptchaGuard)
  @Recaptcha('signup')
  signUp(@Body() dto: SignUpDto, @Req() req: Request) {
    return this.auth.signUp(dto, req.ip ?? 'unknown');
  }
}
