import { createHash, randomBytes } from "node:crypto";
import { addDays, addHours, addMinutes } from "date-fns";
import httpStatus from "http-status";
import jwt from "jsonwebtoken";
import type { Response } from "express";
import { PublishStatus } from "@culturemap/core";
import type { ShareGrant } from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import {
  daoShareLinkCreate,
  daoShareLinkEndIfOpen,
  daoShareLinkFindById,
  daoShareLinkFindByHash,
  daoShareLinkRevoke,
  daoShareLinkTouch,
  daoShareRecordStatus,
  daoShareSessionCreate,
  daoShareSessionDelete,
  daoShareSessionDeleteExpired,
  daoShareSessionState,
} from "../dao/shareLink.js";
import { isEndedStatus } from "../dao/shareLink.js";
import type { ShareLinkRow, ShareSubject } from "../dao/shareLink.js";
import { apiGraphQLError } from "../errors/index.js";
import { ApiError } from "../utils/ApiError.js";
import { TokenTypes } from "../utils/enums.js";

/**
 * Edit links and the sessions of their holders. A link is a random token of which only the hash is
 * stored. Opening it gives a short access token and an opaque refresh cookie (stored as a hash). Both
 * belong to the link: every request that carries one asks the database whether the link, its record
 * and its creator still count, so ending a link ends its sessions at once.
 */

/** The name of the cookie that holds the share session; the admin session has its own. */
export const SHARE_COOKIE = "shareRefreshToken";

/** A link token and a refresh value: 32 random bytes in base64url. */
export const SHARE_SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** The answer to every link that does not open: unknown, malformed, expired, revoked or its record gone. */
export const INVALID_LINK_MESSAGE = "Invalid share link";

/** The answer to a refresh whose session has ended. */
export const SESSION_ENDED_MESSAGE = "Share session ended";

export interface ShareClaims {
  linkId: number;
  sessionId: number;
  subject: ShareSubject;
  recordId: number;
}

/** The rights of an accepted share token (see `authenticateRequest`). */
export interface ShareAuth {
  linkId: number;
  sessionId: number;
  linkExpiresAt: Date;
  grant: ShareGrant;
}

export const shareSecretNew = (): string =>
  randomBytes(32).toString("base64url");

export const shareSecretHash = (secret: string): string =>
  createHash("sha256").update(secret).digest("hex");

/** True for claims of the shape this service writes into a token. */
export const isShareClaims = (value: unknown): value is ShareClaims => {
  if (typeof value !== "object" || value === null) return false;
  const claims = value as Record<string, unknown>;
  return (
    Number.isInteger(claims.linkId) &&
    Number.isInteger(claims.sessionId) &&
    Number.isInteger(claims.recordId) &&
    (claims.subject === "Location" || claims.subject === "Event")
  );
};

/** The roles that may hold a link: the creator must still be an editor or an administrator. */
const CREATOR_ROLES = ["editor", "administrator"];

interface LinkState {
  id: number;
  revokedAt: Date | null;
  expiresAt: Date;
  createdById: number;
  createdBy: { userBanned: boolean; role: string };
  locationId: number | null;
  eventId: number | null;
  location: RecordState | null;
  event: RecordState | null;
}

/** The uses of one image, per relation. */
type ImageUses = Record<string, number>;

interface RecordState {
  status: number;
  heroImageId: number | null;
  heroImage: { _count: ImageUses } | null;
  images: Array<{ id: number; _count: ImageUses }>;
}

const totalUses = (uses: ImageUses): number =>
  Object.values(uses).reduce((sum, count) => sum + count, 0);

/**
 * The grant of a link, or null when the link no longer counts: it is revoked or expired, its creator
 * is banned or no longer an editor or administrator, or its record is missing, trashed or deleted.
 */
export const shareGrantOfLink = (
  link: LinkState,
  now: Date = new Date()
): ShareGrant | null => {
  if (link.revokedAt || link.expiresAt.getTime() <= now.getTime()) return null;
  if (link.createdBy.userBanned || !CREATOR_ROLES.includes(link.createdBy.role))
    return null;

  const subject: ShareSubject | null =
    link.locationId !== null && link.eventId === null
      ? "Location"
      : link.eventId !== null && link.locationId === null
        ? "Event"
        : null;
  if (!subject) return null;

  const record = subject === "Location" ? link.location : link.event;
  const recordId = subject === "Location" ? link.locationId : link.eventId;
  if (
    !record ||
    recordId === null ||
    record.status === PublishStatus.TRASHED ||
    record.status === PublishStatus.DELETED
  )
    return null;

  // An image is edited only while the shared record is its one user: as hero image, in the
  // gallery, or both. Any other use makes it detachable only, so an edit cannot change another page.
  const ownUses = new Map<number, number>();
  const usesOf = new Map<number, number>();
  if (record.heroImageId !== null) {
    ownUses.set(record.heroImageId, 1);
    if (record.heroImage)
      usesOf.set(record.heroImageId, totalUses(record.heroImage._count));
  }
  for (const image of record.images) {
    ownUses.set(image.id, (ownUses.get(image.id) ?? 0) + 1);
    usesOf.set(image.id, totalUses(image._count));
  }

  const imageIds = [...ownUses.keys()];
  const editableImageIds = imageIds.filter(
    (id) => usesOf.get(id) === ownUses.get(id)
  );

  return {
    subject,
    recordId,
    creatorId: link.createdById,
    imageIds,
    editableImageIds,
  };
};

/** Signs a share token. It ends with its link: never after `linkExpiresAt`. */
export const shareTokenGenerate = (
  type: TokenTypes.SHARE | TokenTypes.PREVIEW,
  claims: ShareClaims,
  linkExpiresAt: Date
): { token: string; expires: Date } => {
  const { jwt: jwtConfig } = getApiConfig();
  const minutes =
    type === TokenTypes.SHARE
      ? jwtConfig.expiration.access
      : jwtConfig.expiration.preview;

  const expires = new Date(
    Math.floor(
      Math.min(
        addMinutes(new Date(), minutes).getTime(),
        linkExpiresAt.getTime()
      ) / 1000
    ) * 1000
  );

  const token = jwt.sign(
    {
      type,
      scope: "backend",
      share: claims,
      iat: Math.floor(Date.now() / 1000),
      exp: expires.getTime() / 1000,
    },
    jwtConfig.secret
  );

  return { token, expires };
};

/**
 * Asks the database whether the session of a token still counts: the session exists, belongs to the
 * claimed link and record, and the link passes `shareGrantOfLink`. A preview token gets a grant that
 * reads and changes nothing.
 */
export const shareFromClaims = async (
  claims: ShareClaims,
  { previewOnly }: { previewOnly: boolean }
): Promise<ShareAuth | null> => {
  const session = await daoShareSessionState({ id: claims.sessionId });
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;

  const link = session.shareLink;
  if (link.id !== claims.linkId) return null;

  const grant = shareGrantOfLink(link);
  if (
    !grant ||
    grant.subject !== claims.subject ||
    grant.recordId !== claims.recordId
  )
    return null;

  return {
    linkId: link.id,
    sessionId: session.id,
    linkExpiresAt: link.expiresAt,
    grant: previewOnly ? { ...grant, previewOnly: true } : grant,
  };
};

const cookieSettings = () => {
  const secureCookie = getApiConfig().baseUrl.api.indexOf("localhost") === -1;
  return {
    sameSite: secureCookie ? ("none" as const) : ("lax" as const),
    secure: secureCookie ?? undefined,
    httpOnly: true,
  };
};

/** Sets the share cookie. It lives as long as its session; the admin cookie is never touched. */
export const shareCookieSet = (
  res: Response,
  value: string,
  expiresAt: Date
): void => {
  res.cookie(SHARE_COOKIE, value, {
    ...cookieSettings(),
    maxAge: expiresAt.getTime() - Date.now(),
  });
};

export const shareCookieClear = (res: Response): void => {
  res.cookie(SHARE_COOKIE, "", { ...cookieSettings(), maxAge: 0 });
};

export interface ShareSessionAnswer {
  access: { token: string; expires: string };
  subject: ShareSubject;
  recordId: number;
  linkExpiresAt: Date;
}

const answerFor = (
  claims: ShareClaims,
  linkExpiresAt: Date
): ShareSessionAnswer => {
  const access = shareTokenGenerate(TokenTypes.SHARE, claims, linkExpiresAt);
  return {
    access: { token: access.token, expires: access.expires.toISOString() },
    subject: claims.subject,
    recordId: claims.recordId,
    linkExpiresAt,
  };
};

const invalidLink = () =>
  apiGraphQLError(INVALID_LINK_MESSAGE, "UNAUTHENTICATED");

/** Exchanges a link token for a share session: the access token in the answer, the refresh value in the cookie. */
export const shareLogin = async (
  token: string,
  res: Response
): Promise<ShareSessionAnswer> => {
  if (!SHARE_SECRET_PATTERN.test(token)) throw invalidLink();

  const link = await daoShareLinkFindByHash(shareSecretHash(token));
  const grant = link ? shareGrantOfLink(link) : null;
  if (!link || !grant) throw invalidLink();

  await daoShareSessionDeleteExpired(link.id);

  const refresh = shareSecretNew();
  const expiresAt = new Date(
    Math.min(
      link.expiresAt.getTime(),
      addDays(new Date(), getApiConfig().jwt.expiration.refresh).getTime()
    )
  );
  const session = await daoShareSessionCreate(
    link.id,
    shareSecretHash(refresh),
    expiresAt
  );
  await daoShareLinkTouch(link.id, "lastUsedAt");

  shareCookieSet(res, refresh, expiresAt);

  return answerFor(
    {
      linkId: link.id,
      sessionId: session.id,
      subject: grant.subject,
      recordId: grant.recordId,
    },
    link.expiresAt
  );
};

/**
 * Renews the access token from the share cookie. The cookie is not rotated, so the tabs of one
 * session renew independently. A session that no longer counts clears the cookie.
 */
export const shareRefresh = async (
  cookie: unknown,
  res: Response
): Promise<ShareSessionAnswer> => {
  const ended = () => {
    shareCookieClear(res);
    return apiGraphQLError(SESSION_ENDED_MESSAGE, "UNAUTHENTICATED");
  };

  if (typeof cookie !== "string" || !SHARE_SECRET_PATTERN.test(cookie))
    throw ended();

  const session = await daoShareSessionState({
    refreshHash: shareSecretHash(cookie),
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) throw ended();

  const grant = shareGrantOfLink(session.shareLink);
  if (!grant) throw ended();

  await daoShareLinkTouch(session.shareLink.id, "lastUsedAt");
  shareCookieSet(res, cookie, session.expiresAt);

  return answerFor(
    {
      linkId: session.shareLink.id,
      sessionId: session.id,
      subject: grant.subject,
      recordId: grant.recordId,
    },
    session.shareLink.expiresAt
  );
};

/** Ends the session of the presented cookie and clears the cookie. Always succeeds. */
export const shareLogout = async (
  cookie: unknown,
  res: Response
): Promise<void> => {
  if (typeof cookie === "string" && SHARE_SECRET_PATTERN.test(cookie))
    await daoShareSessionDelete({ refreshHash: shareSecretHash(cookie) });

  shareCookieClear(res);
};

/** The expiry of a new link when the editor names none, and the range an editor may choose from. */
export const SHARE_LINK_DEFAULT_DAYS = 14;
export const SHARE_LINK_MIN_HOURS = 1;
export const SHARE_LINK_MAX_DAYS = 90;
export const SHARE_LINK_NOTE_MAX = 200;

const invalidInput = (key: string) =>
  new ApiError(httpStatus.UNPROCESSABLE_ENTITY, `Invalid ${key} input`);

const expiryOf = (given: Date | null | undefined): Date => {
  if (given === undefined || given === null)
    return addDays(new Date(), SHARE_LINK_DEFAULT_DAYS);

  const time = given instanceof Date ? given.getTime() : Number.NaN;
  const now = new Date();
  if (
    Number.isNaN(time) ||
    time < addHours(now, SHARE_LINK_MIN_HOURS).getTime() ||
    time > addDays(now, SHARE_LINK_MAX_DAYS).getTime()
  )
    throw invalidInput("expiresAt");

  return given;
};

const noteOf = (given: string | null | undefined): string => {
  const note = given ?? "";
  if (note.length > SHARE_LINK_NOTE_MAX) throw invalidInput("note");
  return note;
};

/** The subject and record of a link row. */
export const shareSubjectOf = (
  link: Pick<ShareLinkRow, "locationId" | "eventId">
): { subject: ShareSubject; recordId: number } | null => {
  if (link.locationId !== null && link.eventId === null)
    return { subject: "Location", recordId: link.locationId };
  if (link.eventId !== null && link.locationId === null)
    return { subject: "Event", recordId: link.eventId };
  return null;
};

/** The URL the editor hands out: the admin app's share page with the token after the `#`, which no server sees. */
export const shareUrlOf = (token: string): string =>
  `${getApiConfig().baseUrl.backend}/share#${token}`;

/** A link can only be made to a record that exists and is not trashed or deleted. */
const assertOpenRecord = async (
  subject: ShareSubject,
  recordId: number,
  client?: Parameters<typeof daoShareRecordStatus>[2]
): Promise<void> => {
  const status = await daoShareRecordStatus(subject, recordId, client);
  if (status === null) throw new ApiError(httpStatus.NOT_FOUND, "Not found");
  if (isEndedStatus(status)) throw invalidInput("id");
};

export interface ShareLinkCreatedAnswer {
  link: ShareLinkRow;
  url: string;
}

/** Makes a link. The token leaves the server only here, in the URL of the answer. */
export const shareLinkCreate = async (
  creatorId: number,
  args: {
    subject: ShareSubject;
    id: number;
    expiresAt?: Date | null;
    note?: string | null;
  }
): Promise<ShareLinkCreatedAnswer> => {
  const expiresAt = expiryOf(args.expiresAt);
  const note = noteOf(args.note);
  await assertOpenRecord(args.subject, args.id);

  const token = shareSecretNew();
  const link = await daoShareLinkCreate({
    tokenHash: shareSecretHash(token),
    subject: args.subject,
    recordId: args.id,
    createdById: creatorId,
    expiresAt,
    note,
  });

  return { link, url: shareUrlOf(token) };
};

/**
 * Changes the expiry of a link by ending it and making a new one with the same note, in one
 * transaction: there is never a moment with two live links or none.
 */
export const shareLinkReplace = async (
  creatorId: number,
  link: ShareLinkRow,
  expiresAtGiven: Date
): Promise<ShareLinkCreatedAnswer> => {
  const expiresAt = expiryOf(expiresAtGiven);
  const target = shareSubjectOf(link);
  if (!target) throw invalidInput("id");

  const token = shareSecretNew();

  const created = await getPrismaClient().$transaction(async (tx) => {
    if (!(await daoShareLinkEndIfOpen(link.id, tx))) throw invalidInput("id");
    await assertOpenRecord(target.subject, target.recordId, tx);

    return daoShareLinkCreate(
      {
        tokenHash: shareSecretHash(token),
        subject: target.subject,
        recordId: target.recordId,
        createdById: creatorId,
        expiresAt,
        note: link.note,
      },
      tx
    );
  });

  return { link: created, url: shareUrlOf(token) };
};

/** Ends a link and its sessions. A link that is over already answers the same. */
export const shareLinkRevoke = async (id: number): Promise<void> => {
  const ended = await daoShareLinkRevoke(id);
  if (!ended) throw new ApiError(httpStatus.NOT_FOUND, "Not found");
};

export const shareLinkFind = async (id: number): Promise<ShareLinkRow> => {
  const link = await daoShareLinkFindById(id);
  if (!link) throw new ApiError(httpStatus.NOT_FOUND, "Not found");
  return link;
};
