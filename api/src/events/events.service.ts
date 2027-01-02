import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { jsonString } from '../tags/tag-json';
import type { CreateEventDto, UpdateEventDto } from './event.dto';
import { canonicalTimeZone, isConcluded, MAX_RANGE_DAYS } from './event-time';
import { cancelReminderJobs, syncReminderJobs } from './reminder-jobs';

const SELECT = {
  id: true,
  title: true,
  startAt: true,
  endAt: true,
  durationMin: true,
  timezone: true,
  reminderMin: true,
  location: true,
  description: true,
  color: true,
  maxSubscribers: true,
  createdAt: true,
  updatedAt: true,
  tags: { select: { tag: { select: { id: true, name: true, data: true } } } },
} as const;

type Row = {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  durationMin: number;
  timezone: string;
  reminderMin: number;
  location: string | null;
  description: string | null;
  color: string;
  maxSubscribers: number;
  createdAt: Date;
  updatedAt: Date;
  tags: { tag: { id: number; name: string; data: unknown } }[];
};

export type TagBrief = { id: number; name: string; color: string | null };
export type EventView = Omit<Row, 'tags'> & {
  role: 'organizer';
  tags: TagBrief[];
};

/** Explicit mapping: the organizer id and the trash fields never reach a response. */
const view = (e: Row): EventView => ({
  id: e.id,
  title: e.title,
  startAt: e.startAt,
  endAt: e.endAt,
  durationMin: e.durationMin,
  timezone: e.timezone,
  reminderMin: e.reminderMin,
  location: e.location,
  description: e.description,
  color: e.color,
  maxSubscribers: e.maxSubscribers,
  role: 'organizer',
  tags: e.tags
    .map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      color: jsonString(t.tag.data, 'color'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name)),
  createdAt: e.createdAt,
  updatedAt: e.updatedAt,
});

type Db = Pick<
  PrismaService,
  | 'event'
  | 'eventTag'
  | 'tag'
  | 'userSettings'
  | 'eventSubscription'
  | 'reminderJob'
>;

type UpdateData = {
  title?: string;
  startAt?: Date;
  durationMin?: number;
  timezone?: string;
  reminderMin?: number;
  location?: string | null;
  description?: string | null;
  color?: string;
  maxSubscribers?: number;
};

const MAX_INT4 = 2_147_483_647;
const notFound = () => new NotFoundException({ code: 'EVENT_NOT_FOUND' });
const tagNotFound = () => new NotFoundException({ code: 'TAG_NOT_FOUND' });
const concluded = () => new ConflictException({ code: 'EVENT_CONCLUDED' });
const inPast = () => new BadRequestException({ code: 'EVENT_IN_PAST' });

const blankToNull = (s: string | null | undefined): string | null =>
  s == null || s.trim() === '' ? null : s.trim();

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  private async timeZoneFor(
    db: Db,
    userId: string,
    requested?: string,
  ): Promise<string> {
    if (requested !== undefined) {
      const tz = canonicalTimeZone(requested);
      if (!tz) throw new BadRequestException({ code: 'INVALID_TIMEZONE' });
      return tz;
    }
    const settings = await db.userSettings.findUnique({
      where: { userId },
      select: { timezone: true },
    });
    return (settings && canonicalTimeZone(settings.timezone)) || 'UTC';
  }

  // ---------------------------------------------------------------- queries

  /** Events that overlap [from, to). Step 33 adds the events the user subscribed to. */
  async list(
    userId: string,
    fromIso: string,
    toIso: string,
  ): Promise<EventView[]> {
    const from = new Date(fromIso);
    const to = new Date(toIso);
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      from.getTime() >= to.getTime()
    ) {
      throw new BadRequestException({ code: 'INVALID_RANGE' });
    }
    if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86_400_000) {
      throw new BadRequestException({ code: 'RANGE_TOO_LARGE' });
    }
    const rows = await this.prisma.event.findMany({
      where: {
        userId,
        deletedAt: null,
        startAt: { lt: to },
        endAt: { gt: from },
      },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      select: SELECT,
    });
    return rows.map(view);
  }

  async get(userId: string, id: string): Promise<EventView> {
    const row = await this.prisma.event.findFirst({
      where: { id, userId, deletedAt: null },
      select: SELECT,
    });
    if (!row) throw notFound();
    return view(row);
  }

  // ---------------------------------------------------------------- changes

  async create(userId: string, dto: CreateEventDto): Promise<EventView> {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(startAt.getTime() + dto.durationMin * 60_000);
    if (isConcluded(endAt)) throw inPast();
    const tagIds = dto.tagIds ?? [];

    return this.prisma.$transaction(async (tx) => {
      if (tagIds.length > 0) {
        const found = await tx.tag.count({ where: { id: { in: tagIds } } });
        if (found !== tagIds.length) throw tagNotFound();
      }
      const timezone = await this.timeZoneFor(tx, userId, dto.timezone);
      // ev_end_at is filled by the database trigger and comes back with the row.
      const row = await tx.event.create({
        data: {
          userId,
          title: dto.title,
          startAt,
          durationMin: dto.durationMin,
          timezone,
          ...(dto.reminderMin !== undefined
            ? { reminderMin: dto.reminderMin }
            : {}),
          ...(dto.location !== undefined
            ? { location: blankToNull(dto.location) }
            : {}),
          ...(dto.description !== undefined
            ? { description: blankToNull(dto.description) }
            : {}),
          ...(dto.color !== undefined ? { color: dto.color } : {}),
          ...(dto.maxSubscribers !== undefined
            ? { maxSubscribers: dto.maxSubscribers }
            : {}),
          ...(tagIds.length > 0
            ? { tags: { create: tagIds.map((tagId) => ({ tagId })) } }
            : {}),
        },
        select: SELECT,
      });
      await syncReminderJobs(tx, row);
      return view(row);
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateEventDto,
  ): Promise<EventView> {
    const data: UpdateData = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.startAt !== undefined) data.startAt = new Date(dto.startAt);
    if (dto.durationMin !== undefined) data.durationMin = dto.durationMin;
    if (dto.timezone !== undefined) {
      const tz = canonicalTimeZone(dto.timezone);
      if (!tz) throw new BadRequestException({ code: 'INVALID_TIMEZONE' });
      data.timezone = tz;
    }
    if (dto.reminderMin !== undefined) data.reminderMin = dto.reminderMin;
    if (dto.location !== undefined) data.location = blankToNull(dto.location);
    if (dto.description !== undefined)
      data.description = blankToNull(dto.description);
    if (dto.color !== undefined) data.color = dto.color;
    if (dto.maxSubscribers !== undefined)
      data.maxSubscribers = dto.maxSubscribers;
    if (Object.keys(data).length === 0) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE' });
    }

    return this.prisma.$transaction(async (tx) => {
      const cur = await tx.event.findFirst({
        where: { id, userId, deletedAt: null },
        select: { startAt: true, durationMin: true, endAt: true },
      });
      if (!cur) throw notFound();
      if (isConcluded(cur.endAt)) throw concluded(); // concluded events are read-only

      if (data.startAt !== undefined || data.durationMin !== undefined) {
        const start = data.startAt ?? cur.startAt;
        const minutes = data.durationMin ?? cur.durationMin;
        if (isConcluded(new Date(start.getTime() + minutes * 60_000)))
          throw inPast();
      }
      if (data.maxSubscribers !== undefined) {
        const active = await tx.eventSubscription.count({
          where: { eventId: id, unsubscribedAt: null },
        });
        if (data.maxSubscribers < active) {
          throw new ConflictException({ code: 'MAX_BELOW_SUBSCRIBERS' });
        }
      }

      await tx.event.updateMany({
        where: { id, userId, deletedAt: null },
        data,
      });
      const row = await tx.event.findFirstOrThrow({
        where: { id },
        select: SELECT,
      });
      if (data.startAt !== undefined || data.reminderMin !== undefined) {
        await syncReminderJobs(tx, row); // the start or the lead time moved
      }
      return view(row);
    });
  }

  /** Soft delete: the trigger stamps ev_purge_after. A concluded event may be deleted. */
  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.event.updateMany({
        where: { id, userId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (res.count === 0) throw notFound();
      await cancelReminderJobs(tx, id);
    });
  }

  addTag(userId: string, eventId: string, tagId: number): Promise<EventView> {
    return this.changeTag(userId, eventId, tagId, true);
  }

  removeTag(
    userId: string,
    eventId: string,
    tagId: number,
  ): Promise<EventView> {
    return this.changeTag(userId, eventId, tagId, false);
  }

  private async changeTag(
    userId: string,
    eventId: string,
    tagId: number,
    add: boolean,
  ): Promise<EventView> {
    if (!Number.isInteger(tagId) || tagId < 1 || tagId > MAX_INT4)
      throw tagNotFound();
    return this.prisma.$transaction(async (tx) => {
      const cur = await tx.event.findFirst({
        where: { id: eventId, userId, deletedAt: null },
        select: { endAt: true },
      });
      if (!cur) throw notFound();
      if (isConcluded(cur.endAt)) throw concluded();
      if (add) {
        const tag = await tx.tag.findUnique({
          where: { id: tagId },
          select: { id: true },
        });
        if (!tag) throw tagNotFound();
        await tx.eventTag.createMany({
          data: [{ eventId, tagId }],
          skipDuplicates: true,
        });
      } else {
        await tx.eventTag.deleteMany({ where: { eventId, tagId } });
      }
      const row = await tx.event.findFirstOrThrow({
        where: { id: eventId },
        select: SELECT,
      });
      return view(row);
    });
  }
}
