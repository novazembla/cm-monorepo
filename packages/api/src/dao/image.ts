import { unlinkSync } from "fs";
import { type Image, Prisma } from "../generated/prisma/client.js";
import httpStatus from "http-status";
import { ImageStatus, caslSubject } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import { logger } from "../services/serviceLogging.js";
import {
  abilityWhere,
  andWhere,
  isRecordNotFound,
  isUnrestricted,
  refusedOrMissing,
} from "./ability.js";
import { invalidInput } from "./allowlist.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";
import { authorizationRejected } from "../errors/index.js";
import {
  ApiError,
  filteredOutputByBlacklistOrNotFound,
} from "../utils/index.js";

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
  prismaModel: "Image",
  delegate: (client = getPrismaClient()) => client.image,
  scalarFields: Object.values(Prisma.ImageScalarFieldEnum),
  privateKeysScope: "image",
  owner: { relation: "owner", column: "ownerId" },
  serverWritten: ["meta"],
  afterDelete: removeImageFiles,
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of images: every call takes the caller's ability */
export const daoImage = defineModelDao<Image>(imageDeclaration);

/**
 * A public suggestion can only name the image that a visitor uploaded for a
 * suggestion and that no record uses yet: such an image has the type
 * "suggestion" until a suggestion takes it over. Any other image is refused.
 */
export const daoImageAssertSuggestionImage = async (
  id: number
): Promise<void> => {
  const image = await imageDeclaration
    .delegate()
    .findUnique({ where: { id }, select: { type: true } });

  if (image?.type !== "suggestion") throw invalidInput("heroImage");
};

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
  newOwnerId: number,
  client?: unknown
): Promise<number> =>
  daoImage.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoImage,
  daoImageAssertSuggestionImage,
  daoImageSetToDelete,
  daoImageGetStatusById,
  daoImageChangeOwner,
};

export default defaults;
