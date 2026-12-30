import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../workspaces/current-user.decorator';
import type { AuthUser } from '../workspaces/current-user.decorator';
import { CreateNoteDto, ListNotesQuery, UpdateNoteDto } from './note.dto';
import { NotesService } from './notes.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get('workspaces/:workspaceId/notes')
  list(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: ListNotesQuery,
  ) {
    return this.notes.list(user.userId, workspaceId, query.q);
  }

  @Post('workspaces/:workspaceId/notes')
  create(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() dto: CreateNoteDto,
  ) {
    return this.notes.create(user.userId, workspaceId, dto.name, dto.content);
  }

  @Get('notes/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.notes.get(user.userId, id);
  }

  @Put('notes/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateNoteDto,
  ) {
    return this.notes.update(user.userId, id, dto);
  }

  @Delete('notes/:id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.notes.remove(user.userId, id);
  }
}
