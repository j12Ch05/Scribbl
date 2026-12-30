import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PASSWORD_RE } from './sign-up.dto';

const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class VerifyEmailDto {
  @IsUUID()
  userId!: string;

  @IsString()
  @Length(20, 100)
  token!: string;
}

export class ForgotPasswordDto {
  @Transform(lowerTrim)
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto {
  @Transform(lowerTrim)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(6, 16)
  code!: string;

  @IsString()
  @Matches(PASSWORD_RE, { message: 'PASSWORD_TOO_WEAK' })
  newPassword!: string;
}
