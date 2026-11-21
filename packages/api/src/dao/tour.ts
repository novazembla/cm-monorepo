import httpStatus from "http-status";
import { Tour, TourStop, Prisma } from "@prisma/client";
import { filteredOutputByBlacklist } from "@culturemap/core";

import { ApiError, filteredOutputByBlacklistOrNotFound } from "../utils";
import { getApiConfig } from "../config";
import { getPrismaClient } from "../db/client";
import {
  daoTourStopGetTourStopsByTourId,
  daoTourStopGetTourStopsCountByTourId,
} from "./tourStop";
import {
  daoSharedCheckSlugUnique,
  daoSharedGenerateFullText,
  daoSharedMapJsonToTranslatedColumns,
} from ".";

const prisma = getPrismaClient();

export const daoTourFullTextKeys = [
  "title",
  "slug",
  "duration",
  "distance",
  "teaser",
  "description",
  "metaDesc",
];

export const daoTourTranslatedColumns = [
  "title",
  "slug",
  "duration",
  "distance",
  "teaser",
  "description",
  "metaDesc",
];

export const daoTourCheckSlugUnique = async (
  slug: Record<string, string>,
  uniqueInObject: boolean,
  id?: number
): Promise<{ ok: boolean; errors: Record<string, boolean> }> => {
  return daoSharedCheckSlugUnique(
    prisma.tour.findMany,
    slug,
    uniqueInObject,
    id
  );
};

export const daoTourQuery = async (
  where: Prisma.TourWhereInput,
  include: Prisma.TourInclude | undefined,
  orderBy: any,
  pageIndex: number = 0,
  pageSize: number = getApiConfig().db.defaultPageSize
): Promise<Tour[]> => {
  const tours = await prisma.tour.findMany({
    where,
    include,
    orderBy,
    skip: pageIndex * pageSize,
    take: Math.min(pageSize, getApiConfig().db.maxPageSize),
  });

  return filteredOutputByBlacklist(
    tours,
    getApiConfig().db.privateJSONDataKeys.tour
  );
};

export const daoTourQueryFirst = async (
  where: Prisma.TourWhereInput,
  include?: Prisma.TourInclude | undefined,
  orderBy?: any,
  pageIndex?: number,
  pageSize?: number
): Promise<Tour> => {
  const tour = await prisma.tour.findFirst({
    where,
    include,
    orderBy,
    skip: (pageIndex ?? 0) * (pageSize ?? getApiConfig().db.defaultPageSize),
    take: Math.min(
      pageSize ?? getApiConfig().db.defaultPageSize,
      getApiConfig().db.maxPageSize
    ),
  });

  return filteredOutputByBlacklistOrNotFound(
    tour,
    getApiConfig().db.privateJSONDataKeys.tour
  );
};

export const daoTourQueryCount = async (
  where: Prisma.TourWhereInput
): Promise<number> => {
  return prisma.tour.count({
    where,
  });
};

export const daoTourSelectQuery = async (
  where: Prisma.TourWhereInput,
  select: Prisma.TourSelect,
  orderBy?: any,
  pageIndex: number = 0,
  pageSize: number = getApiConfig().db.defaultPageSize * 3
): Promise<Event[]> => {
  const tours = await prisma.tour.findMany({
    where,
    select,
    orderBy,
    skip: pageIndex * pageSize,
    take: Math.min(pageSize, getApiConfig().db.maxPageSize),
  });

  return filteredOutputByBlacklist(
    tours,
    getApiConfig().db.privateJSONDataKeys.tour
  );
};

export const daoTourGetTourStops = async (id: number): Promise<TourStop[]> => {
  return daoTourStopGetTourStopsByTourId(id);
};

export const daoTourGetById = async (id: number): Promise<Tour> => {
  const tour: Tour | null = await prisma.tour.findUnique({
    where: { id },
  });

  return filteredOutputByBlacklistOrNotFound(
    tour,
    getApiConfig().db.privateJSONDataKeys.tour
  );
};

export const daoTourCreate = async (
  data: Prisma.TourCreateInput
): Promise<Tour> => {
  const result = await daoSharedCheckSlugUnique(
    prisma.tour.findMany,
    (data as any).slug
  );

  if (!result.ok)
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Slug is not unique in [${Object.keys(result.errors).join(",")}]`
    );

  let dbData = daoSharedMapJsonToTranslatedColumns(
    data,
    daoTourTranslatedColumns
  );

  const tour: Tour = await prisma.tour.create({
    data: {
      ...dbData,
      fullText: daoSharedGenerateFullText(
        dbData,
        daoTourFullTextKeys,
        daoTourTranslatedColumns
      ),
    },
  });

  return filteredOutputByBlacklistOrNotFound(
    tour,
    getApiConfig().db.privateJSONDataKeys.tour
  );
};

export const daoTourUpdate = async (
  id: number,
  data: Prisma.TourUpdateInput
): Promise<Tour> => {
  const result = await daoSharedCheckSlugUnique(
    prisma.tour.findMany,
    (data as any).slug,
    true,
    id
  );

  if (!result.ok)
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Slug is not unique in [${Object.keys(result.errors).join(",")}]`
    );

  let dbData = daoSharedMapJsonToTranslatedColumns(
    data,
    daoTourTranslatedColumns
  );

  const tour: Tour = await prisma.tour.update({
    data: {
      ...dbData,
      fullText: daoSharedGenerateFullText(
        dbData,
        daoTourFullTextKeys,
        daoTourTranslatedColumns
      ),
    },
    where: {
      id,
    },
  });

  return filteredOutputByBlacklistOrNotFound(
    tour,
    getApiConfig().db.privateJSONDataKeys.tour
  );
};

export const daoTourDelete = async (id: number): Promise<Tour> => {
  const termCount = await daoTourStopGetTourStopsCountByTourId(id);
  if (termCount > 0)
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `You cannot delete the tour as it still has ${termCount} terms`
    );

  const tour: Tour = await prisma.tour.delete({
    where: {
      id,
    },
  });

  return filteredOutputByBlacklistOrNotFound(
    tour,
    getApiConfig().db.privateJSONDataKeys.tour
  );
};

export const daoTourChangeOwner = async (
  oldOwnerId: number,
  newOwnerId: number
): Promise<number> => {
  const result = await prisma.tour.updateMany({
    data: {
      ownerId: newOwnerId,
    },

    where: {
      ownerId: oldOwnerId,
    },
  });

  return result.count;
};

const defaults = {
  daoTourChangeOwner,
  daoTourQuery,
  daoTourQueryFirst,
  daoTourQueryCount,
  daoTourGetById,
  daoTourCheckSlugUnique,
  daoTourCreate,
  daoTourUpdate,
  daoTourSelectQuery,
  daoTourDelete,
};
export default defaults;
