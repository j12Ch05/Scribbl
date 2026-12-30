import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Body of POST /workspaces and PATCH /workspaces/:id. */
export class WorkspaceNameDto {
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  @Matches(/^[^\r\n\t]+$/) // one line: no line breaks or tabs
  name!: string;
}
