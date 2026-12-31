import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidatorConstraint,
} from 'class-validator';
import type { ValidatorConstraintInterface } from 'class-validator';
import { canonicalTimeZone, MAX_DURATION_MIN } from './event-time';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const ONE_LINE = /^[^\r\n\t]+$/;
const WITH_OFFSET = /(Z|[+-]\d{2}:\d{2})$/; // an instant must say which zone it is in
const COLOR = /^#[0-9a-fA-F]{6}$/;
const MAX_INT4 = 2_147_483_647;

@ValidatorConstraint({ name: 'isTimeZone', async: false })
export class IsTimeZoneConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && canonicalTimeZone(value) !== null;
  }
  defaultMessage(): string {
    return 'timezone must be an IANA time zone such as Europe/Paris';
  }
}

export class CreateEventDto {
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  @Matches(ONE_LINE)
  title!: string;

  @IsISO8601({ strict: true })
  @Matches(WITH_OFFSET)
  startAt!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_DURATION_MIN)
  durationMin!: number;

  @IsOptional()
  @IsString()
  @Validate(IsTimeZoneConstraint)
  timezone?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_080)
  reminderMin?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @Matches(COLOR)
  color?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  maxSubscribers?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_INT4, { each: true })
  tagIds?: number[];
}

/** PATCH: every field optional; null clears location and description. */
export class UpdateEventDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  @Matches(ONE_LINE)
  title?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(WITH_OFFSET)
  startAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_DURATION_MIN)
  durationMin?: number;

  @IsOptional()
  @IsString()
  @Validate(IsTimeZoneConstraint)
  timezone?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_080)
  reminderMin?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @Matches(COLOR)
  color?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  maxSubscribers?: number;
}

export class ListEventsQuery {
  @IsISO8601({ strict: true })
  @Matches(WITH_OFFSET)
  from!: string;

  @IsISO8601({ strict: true })
  @Matches(WITH_OFFSET)
  to!: string;
}
