import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const NAME_RE = /^[^\r\n\t]+$/; // one line

// The exact limit is in bytes and is checked in the service; this only stops absurd bodies early.
const MAX_CHARS = 2_097_152;

export class CreateNoteDto {
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  @Matches(NAME_RE)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_CHARS)
  content?: string;
}

export class UpdateNoteDto {
  @IsInt()
  @Min(1)
  version!: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  @Matches(NAME_RE)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_CHARS)
  content?: string;
}

export class ListNotesQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  q?: string;
}
