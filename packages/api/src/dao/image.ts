import { unlinkSync } from "node:fs";
import { type Image, Prisma } from "../generated/prisma/client.js";
import httpStatus from "http-status";
import { ImageStatus, caslSubject } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";
import { imageClaimKeyMatches } from "../utils/imageClaimKey.js";
import { logger } from "../services/serviceLogging.js";
import {
  abilityWhere,
  andWhere,
  isRecordNotFound,
  isUnrestricted,
  refusedOrMissing,
} from "./ability.js";
import { invalidInput } from "./allowlist.js";
import {
  daoGalleryAssertWithinLimit,
  daoGalleryLock,
  uploadGalleryTargets,
} from "./galleryLimit.js";
import {
  SUGGESTION_IMAGE_TYPE,
  listedImagesWhere,
  statusImagesWhere,
  usedImagesWhere,
} from "./publicImages.js";
import { daoShareRecordChanged } from "./shareLink.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration } from "./model.js";
import { authorizationRejected } from "../errors/index.js";
import {
  ApiError,
  filteredOutputByBlacklistOrNotFound,
} from "../utils/index.js";

/** Removes the files an image row points at; a missing file is logged, never an error. */
const removeImageFiles = async (image: Image) => {
  const meta = image?.meta as
    | {
        availableSizes?: Record<string, { url: string }>;
        uploadFolder?: string;
        originalFilePath?: string;
      }
    | null
    | undefined;
  if (!meta) return;

  const apiConfig = getApiConfig();

  try {
    const sizes = meta.availableSizes;
    if (sizes) {
      const uploadPath = `${apiConfig.baseDir}/${apiConfig.publicDir}${meta.uploadFolder}/`;

      Object.keys(sizes).forEach((size) => {
        const fileName = sizes[size].url.split("/").pop();
        unlinkSync(`${uploadPath}${fileName}`);
      });
    } else if (meta?.originalFilePath) {
      unlinkSync(meta?.originalFilePath);
    }
  } catch (err) {
    logger.error(
      `[CRON:dbHousekeeping]: image delete error - ${(err as Error).message}`
    );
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
  listRestriction: listedImagesWhere,
  afterDelete: removeImageFiles,
};

/** query, count, getById, getFirst, create, update, delete and changeOwner of images: every call takes the caller's ability */
export const daoImage = defineModelDao<Image>(imageDeclaration);

/**
 * The row of an uploaded image. An upload that joins the gallery of a record
 * locks the record first, as a save of it does, creates the image and then
 * counts the gallery, all in one transaction: of two uploads at nine images
 * the second one waits, counts ten and more, and is refused with 400. The
 * refusal rolls the row back. Only the row is written inside the transaction;
 * the file is already stored and is removed by the caller when this throws.
 */
export const daoImageCreateForUpload = async (
  ability: AppAbility,
  connectWith: Record<string, unknown>,
  server: Record<string, unknown>
): Promise<Image> => {
  const targets = uploadGalleryTargets(connectWith);

  if (targets.length === 0)
    return daoImage.create(ability, connectWith, { server });

  return getPrismaClient().$transaction(async (tx) => {
    await daoGalleryLock(tx, targets);

    const image = await daoImage.create(ability, connectWith, {
      server,
      client: tx,
    });

    await daoGalleryAssertWithinLimit(tx, targets, httpStatus.BAD_REQUEST);

    return image;
  });
};

/**
 * A public suggestion takes over the image that its visitor uploaded for a
 * suggestion: the image has the type "suggestion" until then, and only the key
 * that the upload answered opens it. Taking over is one conditional update, so
 * of two suggestions that name the same image only one wins. It runs inside
 * the transaction that stores the suggestion; any refusal ends that
 * transaction and nothing is stored.
 */
export const daoImageClaimSuggestionImage = async (
  client: ApiDbClient,
  connect: { id: number; claimKey?: unknown },
  update: Record<string, unknown> | null = {}
): Promise<void> => {
  const delegate = imageDeclaration.delegate(client);

  const image = await delegate.findUnique({
    where: { id: connect.id },
    select: { id: true, nanoid: true },
  });

  if (!image || !(await imageClaimKeyMatches(image, connect.claimKey)))
    throw invalidInput("heroImage");

  const { count } = await delegate.updateMany({
    where: { id: connect.id, type: SUGGESTION_IMAGE_TYPE },
    data: { ...update, type: "image" },
  });

  if (count !== 1) throw invalidInput("heroImage");
};

/**
 * only what the upload status screen needs. A visitor gets an answer for an image that a published
 * record uses, and for a suggestion image only with its claim key; any other image answers as an
 * id that does not exist, so a caller cannot probe ids. Readers who see more keep what they get.
 */
export const daoImageGetStatusById = async (
  ability: AppAbility,
  id: number,
  claimKey?: unknown
): Promise<Image> => {
  const where = abilityWhere(ability, "read", "Image");
  if (where === null) throw authorizationRejected();

  const delegate = imageDeclaration.delegate();
  const image = await delegate.findFirst({
    where: andWhere({ id }, where, statusImagesWhere(ability)),
    select: {
      id: true,
      nanoid: true,
      type: true,
      status: true,
      meta: true,
    },
  });

  // a suggestion image that no record uses is open to its uploader only: the caller proves it
  // with the claim key
  const proven =
    !image ||
    statusImagesWhere(ability) === undefined ||
    image.type !== SUGGESTION_IMAGE_TYPE ||
    (await delegate.findFirst({
      where: { id, ...usedImagesWhere(ability) },
      select: { id: true },
    })) !== null ||
    (await imageClaimKeyMatches(image, claimKey));

  return filteredOutputByBlacklistOrNotFound(
    proven && image
      ? { id: image.id, status: image.status, meta: image.meta }
      : null,
    getApiConfig().db.privateJSONDataKeys.image
  ) as Image;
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

  let image: Image;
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

/**
 * A link holder removes an image from the shared record. The image must be attached to it (the
 * holder's rules say so). When no other record, tour stop, page, tour or profile uses it, it is
 * deleted like any removed image; otherwise it is only detached from the shared record. Either way
 * the record goes to review. One transaction, so a refused step leaves nothing behind.
 */
export const daoImageRemoveFromShared = async (
  ability: AppAbility,
  share: {
    linkId: number;
    grant: { subject: "Location" | "Event"; recordId: number };
  },
  id: number
): Promise<void> => {
  const { subject, recordId } = share.grant;
  const others = { where: { id: { not: recordId } } };

  await getPrismaClient().$transaction(async (tx) => {
    const stored = await tx.image.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            // the shared record's own two relations are counted without it
            ...(subject === "Location"
              ? { heroImageLocations: others, locations: others }
              : { heroImageEvents: others, events: others }),
            ...(subject === "Location"
              ? { heroImageEvents: true, events: true }
              : { heroImageLocations: true, locations: true }),
            heroImageTours: true,
            heroImagePages: true,
            heroImageTourStops: true,
            tourStops: true,
            profileImageUsers: true,
          },
        },
      },
    });
    if (!stored) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

    if (!ability.can("delete", caslSubject("Image", stored)))
      throw authorizationRejected();

    const usedElsewhere = Object.values(stored._count).some(
      (count) => count > 0
    );

    if (!usedElsewhere) {
      await tx.image.update({
        where: { id },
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
    } else if (subject === "Location") {
      await tx.location.updateMany({
        where: { id: recordId, heroImageId: id },
        data: { heroImageId: null },
      });
      await tx.location.update({
        where: { id: recordId },
        data: { images: { disconnect: { id } } },
      });
    } else {
      await tx.event.updateMany({
        where: { id: recordId, heroImageId: id },
        data: { heroImageId: null },
      });
      await tx.event.update({
        where: { id: recordId },
        data: { images: { disconnect: { id } } },
      });
    }

    await daoShareRecordChanged(share, tx);
  });
};

export const daoImageChangeOwner = (
  ability: AppAbility,
  oldOwnerId: number,
  newOwnerId: number,
  client?: ApiDbClient
): Promise<number> =>
  daoImage.changeOwner(ability, oldOwnerId, newOwnerId, client);

const defaults = {
  daoImage,
  daoImageCreateForUpload,
  daoImageClaimSuggestionImage,
  daoImageSetToDelete,
  daoImageRemoveFromShared,
  daoImageGetStatusById,
  daoImageChangeOwner,
};

export default defaults;
