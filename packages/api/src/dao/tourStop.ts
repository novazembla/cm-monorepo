import httpStatus from "http-status";
import { type TourStop, Prisma } from "../generated/prisma/client.js";
import { PublishStatus } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { ApiError } from "../utils/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient, ApiTransactionClient } from "../db/client.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";
import { abilityWhere, readShape } from "./ability.js";
import { assertChildrenOf } from "./link.js";
import { defineModelDao } from "./model.js";
import { byIdOrder, galleryOrderBy } from "./order.js";
import {
  heroImageSelect,
  shownImagesWhere,
  shownImages,
} from "./publicImages.js";
import type { ModelDeclaration } from "./model.js";

export const daoTourStopFullTextKeys = [
  "title",
  "description",
  "metaDesc",
  "teaser",
];

export const daoTourStopTranslatedColumns = [
  "title",
  "description",
  "metaDesc",
  "teaser",
];

/** the order of a tour's stops: by number; a stop without a number (just created) goes last */
export const tourStopOrderBy: Prisma.TourStopOrderByWithRelationInput[] = [
  { number: "asc" },
  { id: "asc" },
];

/** the stops of a tour that a public reader sees: the stops at published locations */
export const publicTourStopsWhere: Prisma.TourStopWhereInput = {
  location: { status: PublishStatus.PUBLISHED },
};

interface PublicStopRow {
  id: number;
  number?: number | null;
  location?: { status?: number | null } | null;
}

/**
 * The public stops of a tour: the stops at published locations, in the order
 * of their numbers, numbered 1..n. The stops need `id`, `number` and
 * `location.status`. The tour, its stop count, the homepage highlights and the
 * sitemaps all use it, so they agree on the stop a number names.
 */
export const publicTourStops = <S extends PublicStopRow>(stops: S[]): S[] =>
  stops
    .filter((stop) => stop.location?.status === PublishStatus.PUBLISHED)
    .sort(
      (a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.id - b.id
    )
    .map((stop, index) => ({ ...stop, number: index + 1 }));

/**
 * Runs `work` in one transaction that holds the lock of the tour: the
 * renumberings of one tour (after a create, a delete or a reorder) wait for
 * each other. A create inserts its stop inside the same transaction.
 */
const withLockedTour = async <T>(
  tourId: number,
  work: (tx: ApiTransactionClient) => Promise<T>
): Promise<T> =>
  getPrismaClient().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Tour" WHERE "id" = ${tourId} FOR NO KEY UPDATE`;

    return work(tx);
  });

/**
 * Numbers the stops of the tour 1..n in the order of their stored numbers (a
 * stop without a number last, ties by id) and answers the stored rows. Runs
 * inside the transaction that holds the lock of the tour.
 */
const renumberTourStops = async (
  tx: ApiTransactionClient,
  tourId: number
): Promise<TourStop[]> => {
  const stops: TourStop[] = await tx.tourStop.findMany({
    where: { tourId },
    orderBy: tourStopOrderBy,
  });

  const stored: TourStop[] = [];

  for (const [index, stop] of stops.entries())
    stored.push(
      stop.number === index + 1
        ? stop
        : await tx.tourStop.update({
            data: { number: index + 1 },
            where: { id: stop.id },
          })
    );

  return stored;
};

/**
 * Sets the numbers the caller sent for stops of the tour `id`, then numbers all
 * its stops 1..n. Every stop of the list must belong to that tour, else
 * nothing changes; the update names the tour as well, so a stop that moved to
 * another tour in the meantime fails the whole change.
 */
export const daoTourStopReorder = async (
  id: number,
  data: { id: number; number?: number | null }[]
): Promise<number> => {
  await assertChildrenOf(
    "TourStop",
    "tourId",
    id,
    data.map((tS) => tS.id),
    "tourStops"
  );

  return withLockedTour(id, async (tx) => {
    for (const tS of data)
      await tx.tourStop.update({
        data: { number: tS.number },
        where: { id: tS.id, tourId: id },
      });

    await renumberTourStops(tx, id);

    return data.length;
  });
};

/** the stop count of a tour as the caller sees it: a reader of published locations counts the stops at them */
export const stopCountSelect = (publicOnly: boolean) => ({
  select: {
    tourStops: publicOnly ? { where: publicTourStopsWhere } : true,
  },
});

/**
 * The stops a tour answers with, in the order of their numbers. A caller who
 * reads published locations only gets the stops at published locations. `shown` is the `where`
 * of the images the reader is served, for the stops and their locations.
 */
export const tourStopsOfTour = (
  publicOnly: boolean,
  shown: Prisma.ImageWhereInput | undefined
) =>
  ({
    select: {
      id: true,
      locationId: true,
      number: true,
      ...daoSharedGetTranslatedSelectColumns([
        "title",
        "teaser",
        "description",
      ]),
      heroImage: heroImageSelect(shown),
      images: {
        ...shownImages(shown),
        orderBy: galleryOrderBy,
        select: {
          id: true,
          status: true,
          meta: true,
          cropPosition: true,
          ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
        },
      },
      location: {
        select: {
          id: true,
          status: true,
          ...daoSharedGetTranslatedSelectColumns([
            "title",
            "slug",
            "description",
          ]),
          lat: true,
          lng: true,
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
          primaryTerms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              taxonomyId: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
            },
          },
          heroImage: heroImageSelect(shown),
        },
      },
    },
    where: publicOnly ? publicTourStopsWhere : undefined,
    orderBy: tourStopOrderBy,
  }) satisfies Prisma.Tour$tourStopsArgs;

// A stop has no rules of its own: it follows the tour it belongs to. What a
// caller may read, create, update or delete of a stop is decided by the same
// action on the tour; a change to a stop never changes the tour itself.
const tourStopDeclaration: ModelDeclaration<TourStop> = {
  model: "Tour",
  prismaModel: "TourStop",
  delegate: (client = getPrismaClient()) => client.tourStop,
  scalarFields: Object.values(Prisma.TourStopScalarFieldEnum),
  privateKeysScope: "tour",
  translatedColumns: daoTourStopTranslatedColumns,
  fullTextKeys: daoTourStopFullTextKeys,
  contentImages: { gallery: true },

  policyParent: {
    relation: "tour",
    column: "tourId",
    inheritOwner: true,
    load: (id) => getPrismaClient().tour.findUnique({ where: { id } }),
  },

  // a new stop has no number yet (see `daoTourStopCreate`): it goes last, in
  // the transaction that inserted it
  afterWrite: async (stop, action, tx) => {
    if (action !== "create" || stop.tourId === null || !tx) return stop;

    const stored = await renumberTourStops(tx, stop.tourId);

    return stored.find((row) => row.id === stop.id) ?? stop;
  },
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of tour stops: every call takes the caller's ability, the tour decides */
export const daoTourStop = defineModelDao<TourStop>(tourStopDeclaration);

/** one stop with the fields a resolver asked for, if its tour (and for a public reader its location) is readable */
export const daoTourStopRead = async (
  ability: AppAbility,
  id: number,
  fields: Set<string>
): Promise<TourStop> => {
  let include: Prisma.TourStopInclude = {};

  // a reader of published locations only sees the stops at them: the tour
  // answers with those stops and counts them, as the `tour` query does
  const publicOnly = readShape(ability, "Location").publishedOnly;
  const shown = shownImagesWhere(ability, "Tour");

  if (fields.has("tour")) {
    include = {
      tour: publicOnly
        ? {
            include: {
              _count: stopCountSelect(true),
              tourStops: tourStopsOfTour(true, shown),
            },
          }
        : true,
    };
  }

  if (fields.has("location")) {
    include = {
      ...include,
      location: {
        select: {
          id: true,
          ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
        },
      },
    };
  }

  if (fields.has("heroImage")) {
    include = {
      ...include,
      heroImage: heroImageSelect(shown),
    };
  }

  if (fields.has("images")) {
    include = {
      ...include,
      images: {
        ...shownImages(shown),
        orderBy: galleryOrderBy,
        select: {
          id: true,
          status: true,
          meta: true,
          ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
        },
      },
    };
  }

  // a reader who sees published locations only does not find a stop at a
  // location that is not published, as the tour does not list it
  const locationWhere = publicOnly
    ? abilityWhere(ability, "read", "Location")
    : null;

  const stop = await daoTourStop.getFirst(
    ability,
    {
      id,
      ...(locationWhere ? { location: locationWhere } : {}),
    },
    { include: Object.keys(include).length > 0 ? include : undefined }
  );

  if (!publicOnly || !fields.has("number") || stop.tourId === null) return stop;

  // the number of a stop is its place among the stops that reader sees
  const visibleStops = await getPrismaClient().tourStop.findMany({
    where: { tourId: stop.tourId, ...publicTourStopsWhere },
    orderBy: tourStopOrderBy,
    select: { id: true, number: true, location: { select: { status: true } } },
  });
  const place = publicTourStops(visibleStops).find((s) => s.id === stop.id);

  return place ? { ...stop, number: place.number } : stop;
};

/**
 * Creates a stop at the end of the tour `tourId`. The insert and the
 * renumbering are one transaction under the tour's lock: a failure leaves no
 * stop without a number, and the answer carries the stored number.
 */
export const daoTourStopCreate = (
  ability: AppAbility,
  tourId: number,
  data: Record<string, unknown>
): Promise<TourStop> =>
  withLockedTour(tourId, (tx) =>
    daoTourStop.create(ability, { ...data, number: null }, { client: tx })
  );

/** deletes a stop of a tour the caller may delete from and numbers the remaining stops 1..n */
export const daoTourStopDelete = async (
  ability: AppAbility,
  id: number
): Promise<TourStop> => {
  const tourStopInDb = await getPrismaClient().tourStop.findFirst({
    where: { id },
    select: { tourId: true },
  });

  if (!tourStopInDb)
    throw new ApiError(httpStatus.BAD_REQUEST, `Tour stop not found`);

  const { tourId } = tourStopInDb;

  if (tourId === null) return daoTourStop.delete(ability, id);

  return withLockedTour(tourId, async (tx) => {
    const tourStop = await daoTourStop.delete(ability, id, tx);

    await renumberTourStops(tx, tourId);

    return tourStop;
  });
};

/** hands the tour stops of one user to another; the caller needs the right to update them */
export const daoTourStopChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoTourStop.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoTourStop,
  daoTourStopRead,
  daoTourStopCreate,
  daoTourStopDelete,
  daoTourStopChangeOwner,
  daoTourStopReorder,
};

export default defaults;
