import { PublishStatus } from "@culturemap/core";

import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";
import { ownerSelect } from "./owner.js";
import type { OwnerName } from "./owner.js";

const prisma = getPrismaClient();

export type ShareSubject = "Location" | "Event";

/** The columns of a link a caller may see: never the token hash. */
export interface ShareLinkRow {
  id: number;
  locationId: number | null;
  eventId: number | null;
  createdById: number;
  note: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  lastSavedAt: Date | null;
}

const linkRowSelect = {
  id: true,
  locationId: true,
  eventId: true,
  createdById: true,
  note: true,
  createdAt: true,
  expiresAt: true,
  revokedAt: true,
  lastUsedAt: true,
  lastSavedAt: true,
} as const;

/** How many records, tour stops, pages, tours and profiles use an image, in every relation. */
const imageUses = {
  select: {
    heroImageLocations: true,
    locations: true,
    heroImageEvents: true,
    events: true,
    heroImageTours: true,
    heroImagePages: true,
    heroImageTourStops: true,
    tourStops: true,
    profileImageUsers: true,
  },
} as const;

/** What the rules of a link look at on its record: the stage and the images attached to it, with their uses. */
const recordSelect = {
  select: {
    status: true,
    heroImageId: true,
    heroImage: { select: { _count: imageUses } },
    images: { select: { id: true, _count: imageUses } },
  },
} as const;

/** What decides whether a link still counts: the link, its creator and its record, in one read. */
const linkStateSelect = {
  id: true,
  revokedAt: true,
  expiresAt: true,
  createdById: true,
  createdBy: { select: { userBanned: true, role: true } },
  locationId: true,
  eventId: true,
  location: recordSelect,
  event: recordSelect,
} as const;

export type ShareLinkState = NonNullable<
  Awaited<ReturnType<typeof daoShareLinkFindByHash>>
>;

export type ShareSessionState = NonNullable<
  Awaited<ReturnType<typeof daoShareSessionState>>
>;

/** Creates a link to one record. Tests use it directly; the link operations use it too. */
export const daoShareLinkCreate = async (
  data: {
    tokenHash: string;
    subject: ShareSubject;
    recordId: number;
    createdById: number;
    expiresAt: Date;
    note?: string;
  },
  client: ApiDbClient = prisma
): Promise<ShareLinkRow> =>
  client.shareLink.create({
    data: {
      tokenHash: data.tokenHash,
      ...(data.subject === "Location"
        ? { locationId: data.recordId }
        : { eventId: data.recordId }),
      createdById: data.createdById,
      expiresAt: data.expiresAt,
      note: data.note ?? "",
    },
    select: linkRowSelect,
  });

/** The link of a token hash with its creator and record; the caller decides whether it still counts. */
export const daoShareLinkFindByHash = async (tokenHash: string) =>
  prisma.shareLink.findUnique({
    where: { tokenHash },
    select: linkStateSelect,
  });

/** Ends a link: sets `revokedAt` once and deletes its sessions. Null for an unknown link. */
export const daoShareLinkRevoke = async (
  id: number,
  client: ApiDbClient = prisma
): Promise<ShareLinkRow | null> => {
  const link = await client.shareLink.findUnique({
    where: { id },
    select: linkRowSelect,
  });
  if (!link) return null;

  await client.shareSession.deleteMany({ where: { shareLinkId: id } });
  if (link.revokedAt) return link;

  return client.shareLink.update({
    where: { id },
    data: { revokedAt: new Date() },
    select: linkRowSelect,
  });
};

export const daoShareLinkTouch = async (
  id: number,
  column: "lastUsedAt" | "lastSavedAt"
): Promise<void> => {
  await prisma.shareLink.updateMany({
    where: { id },
    data: { [column]: new Date() },
  });
};

export const daoShareSessionCreate = async (
  shareLinkId: number,
  refreshHash: string,
  expiresAt: Date
): Promise<{ id: number }> =>
  prisma.shareSession.create({
    data: { shareLinkId, refreshHash, expiresAt },
    select: { id: true },
  });

/** One read: the session, its link, the link's creator and the record with its images. */
export const daoShareSessionState = async (
  where: { id: number } | { refreshHash: string }
) =>
  prisma.shareSession.findUnique({
    where,
    select: {
      id: true,
      expiresAt: true,
      shareLink: { select: linkStateSelect },
    },
  });

export const daoShareSessionDelete = async (where: {
  refreshHash: string;
}): Promise<number> => {
  const { count } = await prisma.shareSession.deleteMany({ where });
  return count;
};

/** Removes the sessions of one link whose time has passed. */
export const daoShareSessionDeleteExpired = async (
  shareLinkId?: number
): Promise<number> => {
  const { count } = await prisma.shareSession.deleteMany({
    where: {
      expiresAt: { lt: new Date() },
      ...(shareLinkId === undefined ? {} : { shareLinkId }),
    },
  });
  return count;
};

/** True for the stages that end the links of a record. */
export const isEndedStatus = (status: number): boolean =>
  status === PublishStatus.TRASHED || status === PublishStatus.DELETED;

const recordWhere = (subject: ShareSubject, recordId: number) =>
  subject === "Location" ? { locationId: recordId } : { eventId: recordId };

/** One link by its id, for the operations that name a link; null when there is none. */
export const daoShareLinkFindById = async (
  id: number,
  client: ApiDbClient = prisma
): Promise<ShareLinkRow | null> =>
  client.shareLink.findUnique({ where: { id }, select: linkRowSelect });

/** The open links of one record, newest first: not revoked and not expired. Never the token hash. */
export const daoShareLinksActiveOf = async (
  subject: ShareSubject,
  recordId: number
): Promise<Array<ShareLinkRow & { createdBy: OwnerName }>> =>
  prisma.shareLink.findMany({
    where: {
      ...recordWhere(subject, recordId),
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { ...linkRowSelect, createdBy: { select: ownerSelect } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

/** Ends the open links of one record and removes their sessions. */
export const daoShareLinksEndForRecord = async (
  subject: ShareSubject,
  recordId: number,
  client: ApiDbClient = prisma
): Promise<number> => {
  const where = recordWhere(subject, recordId);

  await client.shareSession.deleteMany({ where: { shareLink: where } });
  const { count } = await client.shareLink.updateMany({
    where: { ...where, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  return count;
};

/** Ends the open links of every record that is trashed or deleted (the cron paths that trash in bulk). */
export const daoShareLinksEndForEndedRecords = async (
  client: ApiDbClient = prisma
): Promise<number> => {
  const ended = {
    status: { in: [PublishStatus.TRASHED, PublishStatus.DELETED] },
  };
  const where = {
    revokedAt: null,
    OR: [{ location: ended }, { event: ended }],
  };

  await client.shareSession.deleteMany({ where: { shareLink: where } });
  const { count } = await client.shareLink.updateMany({
    where,
    data: { revokedAt: new Date() },
  });

  return count;
};

/**
 * True when some link of the record saved at or after the record's last change, so the last change
 * came through a link. Any later write by someone else moves `updatedAt` past it.
 */
export const daoShareLinkSavedLast = async (
  subject: ShareSubject,
  recordId: number,
  updatedAt?: Date | null
): Promise<boolean> => {
  let changedAt = updatedAt;
  if (!changedAt) {
    const stored =
      subject === "Location"
        ? await prisma.location.findUnique({
            where: { id: recordId },
            select: { updatedAt: true },
          })
        : await prisma.event.findUnique({
            where: { id: recordId },
            select: { updatedAt: true },
          });
    changedAt = stored?.updatedAt;
  }
  if (!changedAt) return false;

  const link = await prisma.shareLink.findFirst({
    where: {
      ...recordWhere(subject, recordId),
      lastSavedAt: { gte: changedAt },
    },
    select: { id: true },
  });

  return link !== null;
};

/**
 * A change by a link holder that is not a record save (an upload to the record, an image removed
 * from it): the record goes to review like after a save, and the link notes the time. The status is
 * written by the system, because the holder's own rules allow only a save.
 */
export const daoShareRecordChanged = async (
  share: { linkId: number; grant: { subject: ShareSubject; recordId: number } },
  client: ApiDbClient = prisma
): Promise<void> => {
  const { subject, recordId } = share.grant;
  // a record that was trashed in the meantime stays trashed
  const where = {
    id: recordId,
    status: {
      notIn: [
        PublishStatus.FORREVIEW,
        PublishStatus.TRASHED,
        PublishStatus.DELETED,
      ],
    },
  };
  const data = { status: PublishStatus.FORREVIEW };

  if (subject === "Location") await client.location.updateMany({ where, data });
  else await client.event.updateMany({ where, data });

  await client.shareLink.updateMany({
    where: { id: share.linkId },
    data: { lastSavedAt: new Date() },
  });
};

/** The stage of the record a link would open, or null when the record does not exist. */
export const daoShareRecordStatus = async (
  subject: ShareSubject,
  recordId: number,
  client: ApiDbClient = prisma
): Promise<number | null> => {
  const select = { status: true } as const;
  const where = { id: recordId };

  const row =
    subject === "Location"
      ? await client.location.findUnique({ where, select })
      : await client.event.findUnique({ where, select });

  return row?.status ?? null;
};

/**
 * Ends one link that is still open (not revoked, not expired) and removes its sessions. False when
 * the link was already over, so two callers that end the same link do not both go on.
 */
export const daoShareLinkEndIfOpen = async (
  id: number,
  client: ApiDbClient = prisma
): Promise<boolean> => {
  const { count } = await client.shareLink.updateMany({
    where: { id, revokedAt: null, expiresAt: { gt: new Date() } },
    data: { revokedAt: new Date() },
  });
  if (count === 0) return false;

  await client.shareSession.deleteMany({ where: { shareLinkId: id } });
  return true;
};

/** The name of the user who made a link. */
export const daoShareLinkCreator = async (
  userId: number
): Promise<OwnerName | null> =>
  prisma.user.findUnique({ where: { id: userId }, select: ownerSelect });

/** Removes every session that is over: its own time has passed, or its link is revoked or expired. */
export const daoShareSessionsSweep = async (): Promise<number> => {
  const now = new Date();
  const { count } = await prisma.shareSession.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: now } },
        {
          shareLink: {
            OR: [{ revokedAt: { not: null } }, { expiresAt: { lt: now } }],
          },
        },
      ],
    },
  });
  return count;
};
