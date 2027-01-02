import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';
import { WorkspaceTagsController } from './workspace-tags.controller';
import { WorkspaceTagsService } from './workspace-tags.service';

@Module({
  imports: [AuthModule], // for JwtAuthGuard
  controllers: [WorkspacesController, WorkspaceTagsController],
  providers: [WorkspacesService, WorkspaceTagsService],
})
export class WorkspacesModule {}
