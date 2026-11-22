import type { Image } from "@prisma/client";
import httpStatus from "http-status";
import { mkdir } from "fs/promises";
import type { AppAbility, ApiImageMetaInformation } from "@culturemap/core";
import { ImageStatus, defineSystemAbility } from "@culturemap/core";
import { ApiError } from "../utils";
import { getApiConfig } from "../config";
import { nanoid } from "nanoid";
import { daoImage, daoUserQueryFirst } from "../dao";
import { logger } from "./serviceLogging";

export const imageGetUploadInfo = async (): Promise<{
  path: string;
  nanoid: string;
  baseUrl: string;
  uploadFolder: string;
}> => {
  const apiConfig = getApiConfig();

  const date = new Date();

  const uploadFolder = `${apiConfig.uploadDir}/${date.getUTCFullYear()}/${
    date.getUTCMonth() + 1
  }`;
  const path =
    `${apiConfig.baseDir}/${apiConfig.publicDir}/${uploadFolder}`.replace(
      /\/\//g,
      "/"
    );
  const baseUrl = `${apiConfig.baseUrl.api}${uploadFolder}`;

  try {
    await mkdir(path, { recursive: true });
  } catch (e) {
    logger.error(e);
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "[image] upload failed #1"
    );
  }

  return { path, nanoid: nanoid(), baseUrl, uploadFolder };
};

export const imageCreate = async (
  ability: AppAbility,
  ownerId: number,
  imageNanoId: string,
  meta: ApiImageMetaInformation,
  type: "image" | "profile" | "suggestion" = "image",
  connectWith?: any
): Promise<Image> => {
  const image: Image = await daoImage.create(ability, {
    owner: {
      connect: {
        id: ownerId,
      },
    },

    nanoid: imageNanoId,
    meta,
    type,
    status: ImageStatus.UPLOADED,
    ...connectWith,
    ...(type === "profile"
      ? {
          profileImageUsers: {
            connect: {
              id: ownerId,
            },
          },
        }
      : {}),
  });

  if (!image)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "New image could not be created"
    );

  return image;
};

export const suggestionImageCreate = async (
  imageNanoId: string,
  meta: ApiImageMetaInformation
): Promise<Image> => {
  const imageOwner = await daoUserQueryFirst(defineSystemAbility(), {
    ownsSubmittedSuggestions: true,
  });

  if (!imageOwner) {
    logger.error("suggestionImageCreate suggestion owner not found");
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "New suggested image could not be created #1"
    );
  }

  // the suggester is not logged in
  const image = await imageCreate(
    defineSystemAbility(),
    imageOwner.id,
    imageNanoId,
    meta,
    "suggestion"
  );
  return image;
};

const defaults = {
  imageGetUploadInfo,
  imageCreate,
};
export default defaults;
