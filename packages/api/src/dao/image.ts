import { unlinkSync } from "fs";
import { Image, Prisma } from "@prisma/client";
import httpStatus from "http-status";
import { ImageStatus, caslSubject } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { getApiConfig } from "../config";
import { getPrismaClient } from "../db/client";
import { logger } from "../services/serviceLogging";
import {
  abilityWhere,
  andWhere,
  isRecordNotFound,
  isUnrestricted,
  refusedOrMissing,
} from "./ability";
import { defineModelDao } from "./model";
import type { ModelDeclaration } from "./model";
import { authorizationRejected } from "../errors";
import { ApiError, filteredOutputByBlacklistOrNotFound } from "../utils";

/** Removes the files an image row points at; a missing file is logged, never an error. */
const removeImageFiles = async (image: Image) => {
  const meta = image?.meta as any;
  if (!meta) return;

  const apiConfig = getApiConfig();

  try {
    if (meta?.availableSizes) {
      const uploadPath = `${apiConfig.baseDir}/${apiConfig.publicDir}${meta.uploadFolder}/`;

      Object.keys(meta.availableSizes).forEach((size) => {
        const fileName = meta.availableSizes[size].url.split("/").pop();
        unlinkSync(`${uploadPath}${fileName}`);
      });
    } else if (meta?.originalFilePath) {
      unlinkSync(meta?.originalFilePath);
    }
  } catch (err: any) {
    logger.error(`[CRON:dbHousekeeping]: image delete error - ${err.message}`);
  }
};

const imageDeclaration: ModelDeclaration<Image> = {
  model: "Image",
  delegate: (client = getPrismaClient()) => client.image,
  scalarFields: Object.values(Prisma.ImageScalarFieldEnum),
  privateKeysScope: "image",
  owner: { relation: "owner", column: "ownerId" },
  afterDelete: removeImageFiles,
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of images: every call takes the caller's ability */
export const daoImage = defineModelDao<Image>(imageDeclaration);

/** only what the upload status screen needs */
export const daoImageGetStatusById = async (
  ability: AppAbility,
  id: number
): Promise<Image> => {
  const where = abilityWhere(ability, "read", "Image");
  if (where === null) throw authorizationRejected();

  const image = await imageDeclaration.delegate().findFirst({
    where: andWhere({ id }, where),
    select: {
      id: true,
      status: true,
      meta: true,
    },
  });

  return filteredOutputByBlacklistOrNotFound(
    image,
    getApiConfig().db.privateJSONDataKeys.image
  );
};

/** marks an image deleted and lets go of everything that used it; the housekeeping removes the files */
export const daoImageSetToDelete = async (
  ability: AppAbility,
  id: number
): Promise<Image> => {
  const policy = abilityWhere(ability, "delete", "Image");
  if (policy === null) throw authorizationRejected();

  const delegate = imageDeclaration.delegate();
  const stored = await delegate.findUnique({ where: { id } });
  if (!stored) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  if (!ability.can("delete", caslSubject("Image", stored)))
    throw authorizationRejected();

  let image;
  try {
    image = await delegate.update({
      where: isUnrestricted(policy) ? { id } : { id, AND: [policy] },
      data: {
        status: ImageStatus.DELETED,
        events: { set: [] },
        tourStops: { set: [] },
        locations: { set: [] },
        profileImageUsers: { set: [] },
        heroImagePages: { set: [] },
        heroImageEvents: { set: [] },
        heroImageTours: { set: [] },
        heroImageTourStops: { set: [] },
        heroImageLocations: { set: [] },
      },
    });
  } catch (err) {
    if (isRecordNotFound(err)) return refusedOrMissing(delegate, id);
    throw err;
  }

  return filteredOutputByBlacklistOrNotFound(
    image,
    getApiConfig().db.privateJSONDataKeys.image
  );
};

export const daoImageChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number
): Promise<number> => daoImage.changeOwner(ability, oldOwnerId, newOwnerId);

const defaults = {
  daoImage,
  daoImageSetToDelete,
  daoImageGetStatusById,
  daoImageChangeOwner,
};

export default defaults;
