import httpStatus from "http-status";
import { type TourStop, Prisma } from "../generated/prisma/client.js";
import type { AppAbility } from "@culturemap/core";

import { ApiError } from "../utils/index.js";
import { getPrismaClient } from "../db/client.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";
import { abilityWhere, readShape } from "./ability.js";
import { assertChildrenOf } from "./link.js";
import { defineModelDao } from "./model.js";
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

/**
 * Renumbers stops of the tour `id`. Every stop of the list must belong to that
 * tour, else nothing changes; the update names the tour as well, so a stop
 * that moved to another tour in the meantime fails the whole batch.
 */
export const daoTourStopReorder = async (
  id: number,
  data: any
): Promise<number> => {
  const prisma = getPrismaClient();

  await assertChildrenOf(
    "TourStop",
    "tourId",
    id,
    data.map((tS: any) => tS.id),
    "tourStops"
  );

  const promises = await prisma.$transaction(
    data.map((tS: any) => {
      return prisma.tourStop.update({
        data: {
          number: tS.number,
        },
        where: {
          id: tS.id,
          tourId: id,
        },
      });
    })
  );

  return promises.length;
};

const daoTourStopForceReorder = async (tourStopId: number): Promise<number> => {
  const prisma = getPrismaClient();

  let tourStopInDb = await prisma.tourStop.findFirst({
    where: { id: tourStopId },
    select: { tour: true },
  });

  if (!tourStopInDb?.tour?.id) return 0;

  const tourStops = await prisma.tourStop.findMany({
    where: {
      tour: {
        id: tourStopInDb?.tour?.id,
      },
    },
    orderBy: {
      number: "asc",
    },
  });

  if (tourStops) {
    const promises = await prisma.$transaction(
      tourStops.map((tS: any, index: number) => {
        return prisma.tourStop.update({
          data: {
            number: index + 1,
          },
          where: {
            id: tS.id,
          },
        });
      })
    );
    return promises?.length;
  }

  return 0;
};

const heroImageSelect = {
  select: {
    id: true,
    status: true,
    meta: true,
    cropPosition: true,
    ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
  },
};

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

  afterWrite: async (stop, action) => {
    const prisma = getPrismaClient();
    let written = stop;

    if (action === "create") {
      const count = await prisma.tourStop.count({
        where: {
          tourId: stop.tourId,
        },
      });

      if (count > 1) {
        written = await prisma.tourStop.update({
          data: {
            number: count,
          },
          where: {
            id: stop.id,
          },
        });
      }
    }

    await daoTourStopForceReorder(stop.id);

    return written;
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

  if (fields.has("tour")) {
    include = {
      tour: true,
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
      heroImage: heroImageSelect,
    };
  }

  if (fields.has("images")) {
    include = {
      ...include,
      images: {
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
  const locationWhere = readShape(ability, "Location").publishedOnly
    ? abilityWhere(ability, "read", "Location")
    : null;

  return daoTourStop.getFirst(
    ability,
    {
      id,
      ...(locationWhere ? { location: locationWhere } : {}),
    },
    { include: Object.keys(include).length > 0 ? include : undefined }
  );
};

/** deletes a stop of a tour the caller may delete from */
export const daoTourStopDelete = async (
  ability: AppAbility,
  id: number
): Promise<TourStop> => {
  const tourStopInDb = await getPrismaClient().tourStop.findFirst({
    where: { id },
    select: { tour: true },
  });

  if (!tourStopInDb)
    throw new ApiError(httpStatus.BAD_REQUEST, `Tour stop not found`);

  const tourStop = await daoTourStop.delete(ability, id);

  await daoTourStopForceReorder(id);

  return tourStop;
};

/** hands the tour stops of one user to another; the caller needs the right to update them */
export const daoTourStopChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: unknown
): Promise<number> =>
  daoTourStop.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoTourStop,
  daoTourStopRead,
  daoTourStopDelete,
  daoTourStopChangeOwner,
  daoTourStopReorder,
};

export default defaults;
