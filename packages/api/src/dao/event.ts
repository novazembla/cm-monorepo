import {
  type Event,
  type EventDate,
  Prisma,
} from "../generated/prisma/client.js";
import {
  PublishStatus,
  caslSubject,
  defineAbilityFor,
  filteredOutputByBlacklist,
} from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient, ApiTransactionClient } from "../db/client.js";
import httpStatus from "http-status";
import { authorizationRejected } from "../errors/index.js";
import { ApiError } from "../utils/index.js";

import {
  daoSharedCheckSlugUnique,
  daoSharedGetTranslatedSelectColumns,
} from "./shared.js";
import { abilityWhere, readShape } from "./ability.js";
import { ownerInclude } from "./owner.js";
import { daoShareLinksEndForRecord, isEndedStatus } from "./shareLink.js";
import { GALLERY_MAX_IMAGES } from "./allowlist.js";
import { defineModelDao } from "./model.js";
import { byIdOrder, eventDateOrderBy, galleryOrderBy } from "./order.js";
import { shownImagesWhere, shownImages } from "./publicImages.js";
import type { ModelDeclaration, ModelDelegate } from "./model.js";

export const daoEventFullTextKeys = [
  "title",
  "slug",
  "description",
  "metaDesc",
];

export const daoEventTranslatedColumns = [
  "title",
  "slug",
  "description",
  "metaDesc",
];

/**
 * firstEventDate and lastEventDate follow the dates of the event: the first
 * and the last stored date, or none when the event has no dates left. `client`
 * is the transaction's client when the call is part of one.
 */
export const daoEventUpdateBeginAndEnd = async (
  id: number,
  client: ApiDbClient = getPrismaClient()
) => {
  const eventDates: EventDate[] = await client.eventDate.findMany({
    where: {
      eventId: id,
    },
    orderBy: {
      date: "asc",
    },
  });

  await client.event.update({
    data: {
      firstEventDate: eventDates[0]?.date ?? null,
      lastEventDate: eventDates[eventDates.length - 1]?.date ?? null,
    },
    where: {
      id,
    },
  });
};

const sameDates = (a: EventDate[], b: EventDate[]) => {
  if (a.length !== b.length) return false;

  const byId = new Map(b.map((d) => [d.id, d]));

  return a.every((d) => {
    const other = byId.get(d.id);

    return (
      !!other &&
      other.date.getTime() === d.date.getTime() &&
      other.begin.getTime() === d.begin.getTime() &&
      other.end.getTime() === d.end.getTime()
    );
  });
};

/**
 * The check of an event update that was based on `expected` dates: it refuses
 * the update when another save changed the dates since they were read.
 */
export const daoEventExpectDates =
  (id: number, expected: EventDate[]) => async (tx: ApiTransactionClient) => {
    const stored: EventDate[] = await tx.eventDate.findMany({
      where: { eventId: id },
    });

    if (!sameDates(stored, expected))
      throw new ApiError(
        httpStatus.CONFLICT,
        "The record is being changed by someone else, please try again"
      );
  };

/** events without dates come last when a list sorts by one of these, in both directions */
export const daoEventNullsLast = ["firstEventDate", "lastEventDate"] as const;

const eventDeclaration: ModelDeclaration<Event> = {
  model: "Event",
  prismaModel: "Event",
  delegate: (client = getPrismaClient()) => client.event,
  scalarFields: Object.values(Prisma.EventScalarFieldEnum),
  privateKeysScope: "event",
  translatedColumns: daoEventTranslatedColumns,
  fullTextKeys: daoEventFullTextKeys,
  slug: { uniqueInObject: true },
  nullsLast: daoEventNullsLast,
  jsonColumns: ["meta", "socialMedia", "fullAddress"],
  owner: { relation: "owner", column: "ownerId" },
  createDefaults: { isImported: false },
  reviewOnSave: true,
  contentImages: { gallery: true },

  // a caller whose rules decide `status` or `owner` cannot narrow those keys
  // with the client filter: the client key is dropped and the rules apply
  readOverrides: (clientWhere, ability) => {
    const shape = readShape(ability, "Event");
    const where = { ...clientWhere };

    if (shape.publishedOnly || shape.statusHidden) delete where.status;
    if (shape.ownRecordsOnly) delete where.owner;

    return where;
  },

  includes: {
    list: (fields, view, ability) => {
      let include: Prisma.EventInclude = {};
      const shown = shownImagesWhere(ability, "Event");

      if (fields.has("terms")) {
        include = {
          ...include,
          terms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              color: true,
              colorDark: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };
      }

      if (fields.has("primaryTerms")) {
        include = {
          ...include,
          primaryTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              color: true,
              colorDark: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };
      }

      if (fields.has("placeTerms")) {
        include = {
          ...include,
          placeTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              color: true,
              colorDark: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };
      }

      if (fields.has("heroImage")) {
        include = {
          ...include,
          heroImage: {
            ...shownImages(shown),
            select: {
              id: true,
              status: true,
              meta: true,
              cropPosition: true,
              ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
            },
          },
        };
      }

      if (fields.has("dates")) {
        include = {
          ...include,
          dates: {
            select: {
              id: true,
              date: true,
              begin: true,
              end: true,
            },
            orderBy: eventDateOrderBy,
          },
        };
      }

      if (fields.has("locations")) {
        include = {
          ...include,
          locations: {
            ...(view === "public"
              ? {
                  where: {
                    status: PublishStatus.PUBLISHED,
                  },
                }
              : {}),
            orderBy: byIdOrder,
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "description",
                "slug",
              ]),
              address: true,
              lat: true,
              lng: true,
            },
          },
        };
      }

      include = { ...include, ...ownerInclude(ability, "Event", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },

    single: (fields, view, ability) => {
      let include: Prisma.EventInclude = {};
      const shown = shownImagesWhere(ability, "Event");

      if (fields.has("terms"))
        include = {
          ...include,
          terms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              iconKey: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("primaryTerms"))
        include = {
          ...include,
          primaryTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              iconKey: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("placeTerms"))
        include = {
          ...include,
          placeTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              iconKey: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
        };

      if (fields.has("heroImage"))
        include = {
          ...include,
          heroImage: {
            ...shownImages(shown),
            select: {
              id: true,
              status: true,
              meta: true,
              cropPosition: true,
              ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
            },
          },
        };

      if (fields.has("dates"))
        include = {
          ...include,
          dates: {
            select: {
              id: true,
              date: true,
              begin: true,
              end: true,
            },
            orderBy: eventDateOrderBy,
          },
        };

      if (fields.has("images"))
        include = {
          ...include,
          images: {
            ...shownImages(shown),
            select: {
              id: true,
              status: true,
              meta: true,
              ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
            },
            orderBy: galleryOrderBy,
          },
        };

      if (fields.has("locations"))
        include = {
          ...include,
          locations: {
            ...(view === "public"
              ? {
                  where: {
                    status: PublishStatus.PUBLISHED,
                  },
                }
              : {}),
            orderBy: byIdOrder,
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "description",
                "slug",
              ]),
              address: true,
              lat: true,
              lng: true,
              primaryTerms: { orderBy: byIdOrder },
              terms: { orderBy: byIdOrder },
              heroImage: {
                ...shownImages(shown),
                select: {
                  id: true,
                  status: true,
                  meta: true,
                  cropPosition: true,
                  ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
                },
              },
            },
          },
        };

      include = { ...include, ...ownerInclude(ability, "Event", fields) };

      return Object.keys(include).length > 0 ? include : undefined;
    },
  },

  afterWrite: async (event, action, client) => {
    if (action === "create") await daoEventUpdateBeginAndEnd(event.id, client);

    // a trashed event ends its edit links
    if (action === "update" && isEndedStatus(event.status))
      await daoShareLinksEndForRecord("Event", event.id, client);
  },

  lockOnUpdate: true,
  afterUpdateInTransaction: (event, tx) =>
    daoEventUpdateBeginAndEnd(event.id, tx),

  beforeDelete: async (id, tx) => {
    await tx.eventDate.deleteMany({
      where: {
        event: {
          id,
        },
      },
    });
  },
};

/** query, count, getById, getFirst, create, update and delete of events: every call takes the caller's ability */
export const daoEvent = defineModelDao<Event>(eventDeclaration);

/** the dates of an event the caller may read (none for another event) */
export const daoEventGetDatesById = async (
  ability: AppAbility,
  id: number
): Promise<EventDate[]> => {
  const readWhere = abilityWhere(ability, "read", "Event");
  if (readWhere === null) return [];

  const eventDates: EventDate[] = await getPrismaClient().eventDate.findMany({
    where: {
      event: {
        id,
        AND: [readWhere],
      },
    },
  });

  return filteredOutputByBlacklist(
    eventDates,
    getApiConfig().db.privateJSONDataKeys.event
  );
};

/** the languages of an event's slugs, each with the word its copy's slug gets */
const copySlugSuffix = { de: "duplikat", en: "copy" } as const;

/** what a copy takes from its source: the relations as ids, next to the columns */
export type EventCopySource = Event & {
  dates: EventDate[];
  terms: { id: number }[];
  primaryTerms: { id: number }[];
  placeTerms: { id: number }[];
  locations: { id: number }[];
  images: { id: number }[];
};

/**
 * Locks the event and reads it with everything a copy needs. The caller needs
 * the right to update it, the answer for a missing or foreign event is the one
 * an update gives. The lock lets two copies of one event follow each other, so
 * the second one sees the slugs of the first.
 */
export const daoEventLoadForCopy = async (
  ability: AppAbility,
  id: number,
  tx: ApiTransactionClient
): Promise<EventCopySource> => {
  await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${id} FOR UPDATE`;

  const source: EventCopySource | null = await tx.event.findUnique({
    where: { id },
    include: {
      dates: { orderBy: eventDateOrderBy },
      terms: { select: { id: true }, orderBy: byIdOrder },
      primaryTerms: { select: { id: true }, orderBy: byIdOrder },
      placeTerms: { select: { id: true }, orderBy: byIdOrder },
      locations: { select: { id: true }, orderBy: byIdOrder },
      images: { select: { id: true }, orderBy: galleryOrderBy },
    },
  });

  if (!source) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  if (!ability.can("update", caslSubject("Event", source)))
    throw authorizationRejected();

  return source;
};

/**
 * The slugs of the copy of an event: the source's slug of each language with
 * `-duplikat` / `-copy`, and `-2`, `-3`, ... after it until both are free. When
 * the source is itself a copy (its German title ends in " - Duplikat" or its
 * English title in " - Copy"), its slugs are taken without that ending first,
 * so the copy of "fest-duplikat-2" starts again at "fest-duplikat". Any other
 * slug is the base as it is, whatever it ends with. An empty slug stays empty.
 */
export const daoEventCopySlugs = async (
  tx: ApiTransactionClient,
  source: Pick<Event, "slug_de" | "slug_en" | "title_de" | "title_en">
): Promise<{ de: string; en: string }> => {
  const isCopy =
    source.title_de.endsWith(" - Duplikat") ||
    source.title_en.endsWith(" - Copy");
  const bases = {
    de: isCopy
      ? stripCopyEnding(source.slug_de, copySlugSuffix.de)
      : source.slug_de,
    en: isCopy
      ? stripCopyEnding(source.slug_en, copySlugSuffix.en)
      : source.slug_en,
  };

  for (let n = 1; ; n += 1) {
    const slug = {
      de: bases.de ? copySlug(bases.de, copySlugSuffix.de, n) : "",
      en: bases.en ? copySlug(bases.en, copySlugSuffix.en, n) : "",
    };

    const result = await daoSharedCheckSlugUnique(
      tx.event.findMany,
      slug,
      true
    );
    if (result.ok) return slug;
  }
};

const stripCopyEnding = (slug: string, suffix: string) =>
  slug.replace(new RegExp(`-${suffix}(-\\d+)?$`), "") || slug;

const copySlug = (base: string, suffix: string, n: number) =>
  n === 1 ? `${base}-${suffix}` : `${base}-${suffix}-${n}`;

/**
 * What a copy of the event may link for this caller: the terms, venues and
 * images the caller could link by hand, with the same rules a write of the
 * event applies (read for terms and venues, also what any visitor may read;
 * update for images). What the caller may not link is left out.
 */
export const daoEventLinkableForCopy = async (
  ability: AppAbility,
  tx: ApiTransactionClient,
  source: EventCopySource
) => {
  const guest = defineAbilityFor(null);

  const keep = async (
    delegate: "term" | "location" | "image",
    subject: "Term" | "Location" | "Image",
    action: "read" | "update",
    wanted: number[]
  ): Promise<number[]> => {
    if (wanted.length === 0) return [];

    const rows = await (tx[delegate] as unknown as ModelDelegate).findMany({
      where: { id: { in: wanted } },
    });
    const allowed = new Set(
      rows
        .filter((row) => {
          const record = caslSubject(subject, row);
          return (
            ability.can(action, record) ||
            (action === "read" && guest.can("read", record))
          );
        })
        .map((row) => row.id as number)
    );

    return wanted.filter((id) => allowed.has(id));
  };

  const terms = (rows: { id: number }[]) =>
    keep(
      "term",
      "Term",
      "read",
      rows.map((r) => r.id)
    );

  return {
    terms: await terms(source.terms),
    primaryTerms: await terms(source.primaryTerms),
    placeTerms: await terms(source.placeTerms),
    locations: await keep(
      "location",
      "Location",
      "read",
      source.locations.map((r) => r.id)
    ),
    heroImageId:
      source.heroImageId === null
        ? null
        : ((await keep("image", "Image", "update", [source.heroImageId]))[0] ??
          null),
    // a copy holds at most what a gallery may hold: the first images in gallery order
    galleryIds: (
      await keep(
        "image",
        "Image",
        "update",
        source.images.map((r) => r.id)
      )
    ).slice(0, GALLERY_MAX_IMAGES),
  };
};

/** Links images to the gallery of an event as the same image rows. */
export const daoEventLinkGallery = async (
  tx: ApiTransactionClient,
  eventId: number,
  imageIds: number[]
): Promise<void> => {
  if (imageIds.length === 0) return;

  await tx.event.update({
    where: { id: eventId },
    data: { images: { connect: imageIds.map((id) => ({ id })) } },
  });
};

/** hands the events of one user to another; the caller needs the right to update them */
export const daoEventChangeOwner = async (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client: ApiDbClient = getPrismaClient()
): Promise<number> => {
  const updateWhere = abilityWhere(ability, "update", "Event");
  if (updateWhere === null) throw authorizationRejected();

  const result = await client.event.updateMany({
    data: {
      ownerId: newOwnerId,
    },

    where: {
      ownerId: oldOwnerId,
      AND: [updateWhere],
    },
  });

  return result.count;
};

const defaults = {
  daoEvent,
  daoEventChangeOwner,
  daoEventGetDatesById,
  daoEventExpectDates,
  daoEventLoadForCopy,
  daoEventCopySlugs,
  daoEventLinkableForCopy,
  daoEventLinkGallery,
};

export default defaults;
