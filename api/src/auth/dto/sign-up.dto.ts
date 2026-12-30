import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const PASSWORD_RE =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export class SignUpDto {
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  firstName!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 100)
  lastName!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[0-9 ()-]{6,20}$/)
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthDate!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 50)
  handle!: string;

  @IsString()
  @Matches(PASSWORD_RE, { message: 'PASSWORD_TOO_WEAK' })
  password!: string;
  @Equals(true) tosAccepted!: boolean;

  @IsOptional()
  @IsIn(['en', 'fr', 'ar'])
  language?: 'en' | 'fr' | 'ar';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
