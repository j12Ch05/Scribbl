import {
  Controller,
  Delete,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from './current-user.decorator';
import type { AuthUser } from './current-user.decorator';
import { WorkspaceTagsService } from './workspace-tags.service';

@Controller('workspaces/:workspaceId/tags')
@UseGuards(JwtAuthGuard)
export class WorkspaceTagsController {
  constructor(private readonly tags: WorkspaceTagsService) {}

  @Put(':tagId')
  add(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('tagId', ParseIntPipe) tagId: number,
  ) {
    return this.tags.add(user.userId, workspaceId, tagId);
  }

  @Delete(':tagId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('tagId', ParseIntPipe) tagId: number,
  ) {
    return this.tags.remove(user.userId, workspaceId, tagId);
  }
}
