import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { RecaptchaModule } from '../common/recaptcha/recaptcha.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PasswordService } from './password.service';
import { ChallengeService } from './challenge.service';

@Module({
  imports: [
    RecaptchaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
        if (secret.length < 32)
          throw new Error('JWT_ACCESS_SECRET must be at least 32 characters');
        return { secret, signOptions: { algorithm: 'HS256', expiresIn: 1800 } };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, JwtAuthGuard, ChallengeService],
  exports: [PasswordService, JwtAuthGuard, JwtModule],
})
export class AuthModule {}
