import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { CryptoService } from '../common/crypto/crypto.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { NoteStorage } from './note-storage';

export const MAX_NOTES = 9999;
/** Content must be strictly smaller than 2 MiB (UTF-8 bytes). */
export const MAX_CONTENT_BYTES = 2 * 1024 * 1024;

type Role = 'owner' | 'write' | 'read';
const RANK: Record<Role, number> = { read: 1, write: 2, owner: 3 };

const SELECT = {
  id: true,
  workspaceId: true,
  name: true,
  version: true,
  sizeBytes: true,
  createdAt: true,
  updatedAt: true,
} as const;

type Meta = {
  id: string;
  workspaceId: string;
  name: string;
  version: number;
  sizeBytes: number;
  createdAt: Date;
  updatedAt: Date;
};
export type NoteMeta = Meta;
export type NoteFull = Meta & { content: string };

/** Explicit mapping: the storage key and internal columns never reach a response. */
const meta = (n: Meta): Meta => ({
  id: n.id,
  workspaceId: n.workspaceId,
  name: n.name,
  version: n.version,
  sizeBytes: n.sizeBytes,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

type Db = Pick<PrismaService, 'workspace' | 'note'>;

const noteNotFound = () => new NotFoundException({ code: 'NOTE_NOT_FOUND' });
const workspaceNotFound = () =>
  new NotFoundException({ code: 'WORKSPACE_NOT_FOUND' });
const forbidden = () => new ForbiddenException({ code: 'FORBIDDEN' });

@Injectable()
export class NotesService {
  private readonly log = new Logger(NotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: NoteStorage,
    private readonly crypto: CryptoService,
  ) {}

  // ---------------------------------------------------------------- access

  /** The one place that decides who is what in a workspace. Step 37 adds accepted members here. */
  private async roleIn(
    db: Db,
    userId: string,
    workspaceId: string,
  ): Promise<Role | null> {
    const w = await db.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: { userId: true },
    });
    if (!w) return null;
    if (w.userId === userId) return 'owner';
    return null;
  }

  private async requireWorkspace(
    db: Db,
    userId: string,
    workspaceId: string,
    need: Role,
  ): Promise<void> {
    const role = await this.roleIn(db, userId, workspaceId);
    if (!role) throw workspaceNotFound();
    if (RANK[role] < RANK[need]) throw forbidden();
  }

  private async loadNote(
    db: Db,
    userId: string,
    noteId: string,
    need: Role,
  ): Promise<Meta & { s3Key: string }> {
    const note = await db.note.findFirst({
      where: { id: noteId, deletedAt: null },
      select: { ...SELECT, s3Key: true },
    });
    if (!note) throw noteNotFound();
    const role = await this.roleIn(db, userId, note.workspaceId);
    if (!role) throw noteNotFound(); // a trashed workspace or a stranger: same answer
    if (RANK[role] < RANK[need]) throw forbidden();
    return note;
  }

  private toBytes(content: string): Buffer {
    const bytes = Buffer.from(content, 'utf8');
    if (bytes.length >= MAX_CONTENT_BYTES) {
      throw new PayloadTooLargeException({ code: 'NOTE_TOO_LARGE' });
    }
    return bytes;
  }

  // ---------------------------------------------------------------- queries

  async list(
    userId: string,
    workspaceId: string,
    q?: string,
  ): Promise<NoteMeta[]> {
    await this.requireWorkspace(this.prisma, userId, workspaceId, 'read');
    const nameFilter = q
      ? { name: { startsWith: escapeLike(q), mode: 'insensitive' as const } }
      : {};
    const rows = await this.prisma.note.findMany({
      where: { workspaceId, deletedAt: null, ...nameFilter },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: SELECT,
    });
    return rows.map(meta);
  }

  async get(userId: string, noteId: string): Promise<NoteFull> {
    const note = await this.loadNote(this.prisma, userId, noteId, 'read');
    try {
      const sealed = await this.storage.get(note.s3Key);
      const plain = this.crypto.decryptFile(sealed, note.id);
      return { ...meta(note), content: plain.toString('utf8') };
    } catch (e) {
      this.log.error(
        `note ${note.id}: file unreadable (${(e as Error).message})`,
      );
      throw new InternalServerErrorException({ code: 'NOTE_FILE_UNAVAILABLE' });
    }
  }

  // ---------------------------------------------------------------- changes

  async create(
    userId: string,
    workspaceId: string,
    name: string,
    content = '',
  ): Promise<NoteFull> {
    const bytes = this.toBytes(content);
    const id = randomUUID(); // the file is encrypted against this id, so it must exist first
    const s3Key = `notes/${id}.enc`;
    let stored = false;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.requireWorkspace(tx, userId, workspaceId, 'write');

        // The cap is a count: lock the workspace row so parallel creates run one after the other.
        await tx.$queryRaw<{ w_id: string }[]>`
          SELECT w_id FROM workspaces
           WHERE w_id = ${workspaceId}::uuid AND w_deleted_at IS NULL
             FOR UPDATE`;

        const live = await tx.note.count({
          where: { workspaceId, deletedAt: null }, // trashed notes do not count
        });
        if (live >= MAX_NOTES) {
          throw new ConflictException({ code: 'NOTE_LIMIT_REACHED' });
        }

        const row = await tx.note.create({
          data: {
            id,
            workspaceId,
            name,
            s3Key,
            sizeBytes: bytes.length,
            lastEditorId: userId,
          },
          select: SELECT,
        });
        // If this fails the transaction rolls back: no row without a file.
        await this.storage.put(s3Key, this.crypto.encryptFile(bytes, id));
        stored = true;
        return { ...meta(row), content };
      });
    } catch (e) {
      if (stored) await this.storage.remove(s3Key).catch(() => undefined); // commit failed after the upload
      throw e;
    }
  }

  async update(
    userId: string,
    noteId: string,
    dto: { version: number; name?: string; content?: string },
  ): Promise<NoteMeta> {
    if (dto.name === undefined && dto.content === undefined) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE' });
    }
    const bytes = dto.content === undefined ? null : this.toBytes(dto.content);
    const note = await this.loadNote(this.prisma, userId, noteId, 'write');

    return this.prisma.$transaction(async (tx) => {
      // Step 24: only the holder of the current version may save.
      const res = await tx.note.updateMany({
        where: { id: noteId, version: dto.version, deletedAt: null },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(bytes ? { sizeBytes: bytes.length } : {}),
          version: { increment: 1 },
          lastEditorId: userId,
        },
      });
      if (res.count === 0) {
        const cur = await tx.note.findFirst({
          where: { id: noteId, deletedAt: null },
          select: { version: true },
        });
        if (!cur) throw noteNotFound();
        throw new ConflictException({
          code: 'NOTE_VERSION_CONFLICT',
          currentVersion: cur.version,
        });
      }
      // Overwrite the file only after the version check passed. A failure here rolls the update back.
      if (bytes) {
        await this.storage.put(
          note.s3Key,
          this.crypto.encryptFile(bytes, noteId),
        );
      }
      const row = await tx.note.findFirstOrThrow({
        where: { id: noteId },
        select: SELECT,
      });
      return meta(row);
    });
  }

  /** Soft delete: the file stays until the purge job; only the owner may delete. */
  async remove(userId: string, noteId: string): Promise<void> {
    await this.loadNote(this.prisma, userId, noteId, 'owner');
    const res = await this.prisma.note.updateMany({
      where: { id: noteId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (res.count === 0) throw noteNotFound();
  }
}
/** Prisma passes startsWith straight into LIKE, so wildcard characters must be escaped here. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, '\\$&');
