import { Injectable, Logger } from '@nestjs/common';
import { CryptoService } from '../common/crypto/crypto.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { PasswordService } from './password.service';
import { SignUpDto } from './dto/sign-up.dto';

export const TOS_VERSION = '2026-12-29'; // bump when the terms change
const LANG_ID = { en: 1, fr: 2, ar: 3 } as const; // seed order in schema.sql
export const SIGNUP_REPLY = {
  message: 'If the details are valid, check your email to verify your account.',
};

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
  ) {}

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
      // TODO(step 19): create the verification challenge and enqueue the 'verify' email (priority 1) here.
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return SIGNUP_REPLY; // two sign-ups raced on the same email
      throw e;
    }
    return SIGNUP_REPLY;
  }
}
