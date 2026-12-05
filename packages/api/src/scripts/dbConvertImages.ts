// !!!! Attention main thread also has to import "sharp" to ensure that the C libraries are always available
import sharp from "sharp";

// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import type {
  ApiImageMetaInformation,
  ApiImageSizeInfo,
  ApiImageFormatInfo,
} from "@culturemap/core";
import { ImageStatus } from "@culturemap/core";

import logger from "../services/serviceLogging.js";
import { getApiConfig } from "../config/index.js";
import type { ApiPrismaClient } from "../db/client.js";
import { createPrismaClient } from "../db/client.js";
import { runJobCli } from "./lib/jobRun.js";

/** The part of the image meta data that locates the original and its sizes on disk. */
type ImageFileMeta = Pick<
  ApiImageMetaInformation,
  "uploadFolder" | "originalFilePath"
>;

/** the upload folder is stored with a leading slash by uploads; the URL and the path are built with exactly one slash either way */
const sizeLocation = (imageMeta: ImageFileMeta, newImgFileName: string) => {
  const apiConfig = getApiConfig();
  const folder = String(imageMeta.uploadFolder).replace(/^\/+|\/+$/g, "");
  return {
    url: `${apiConfig.baseUrl.api}/${folder}/${newImgFileName}`,
    path: `${apiConfig.baseDir}/${apiConfig.publicDir}/${folder}/${newImgFileName}`,
  };
};

const createImageSizeWebP = async (
  size: ApiImageFormatInfo,
  nanoid: string,
  imageMeta: ImageFileMeta
): Promise<ApiImageSizeInfo> => {
  return new Promise((resolve, reject) => {
    const newImgFileName = `${nanoid}-${size.width}-${size.height}.webp`;
    const { url: newImgUrl, path: newImgPath } = sizeLocation(
      imageMeta,
      newImgFileName
    );

    sharp(imageMeta.originalFilePath)
      .resize(size.width, size.height, {
        fit: size.crop ? sharp.fit.cover : sharp.fit.inside,
      })
      .toFile(newImgPath)
      .then((resizedImageMeta) => {
        resolve({
          width: resizedImageMeta.width,
          height: resizedImageMeta.height,
          url: newImgUrl,
          isJpg: false,
          isWebP: true,
        });
      })
      .catch((Err) => {
        logger.info(JSON.stringify(Err));
        reject(Err);
      });
  });
};

const createImageSizeJpg = async (
  size: ApiImageFormatInfo,
  nanoid: string,
  imageMeta: ImageFileMeta
): Promise<ApiImageSizeInfo> => {
  return new Promise((resolve, reject) => {
    const newImgFileName = `${nanoid}-${size.width}-${size.height}.jpg`;
    const { url: newImgUrl, path: newImgPath } = sizeLocation(
      imageMeta,
      newImgFileName
    );

    sharp(imageMeta.originalFilePath)
      .resize(size.width, size.height, {
        fit: size.crop ? sharp.fit.cover : sharp.fit.inside,
      })
      .jpeg({
        mozjpeg: true,
      })
      .toFile(newImgPath)
      .then((resizedImageMeta) => {
        resolve({
          width: resizedImageMeta.width,
          height: resizedImageMeta.height,
          url: newImgUrl,
          isJpg: true,
          isWebP: false,
        });
      })
      .catch((Err) => {
        logger.info(JSON.stringify(Err));
        reject(Err);
      });
  });
};

/** Creates the sizes of one image and stores them; the image ends READY. */
const convertImage = async (
  prisma: ApiPrismaClient,
  image: { id: number; meta: unknown; nanoid: string }
) => {
  const apiConfig = getApiConfig();

  if (!image.meta) throw Error("Faulty meta data (no meta)");

  const meta = image.meta as ApiImageMetaInformation;

  if (!meta.originalFilePath)
    throw Error("Faulty meta data (no originalFileName)");

  const originalImageMetaData = await sharp(meta.originalFilePath).metadata();

  if (!originalImageMetaData)
    throw Error("Original image meta data read error");

  const originalWidth = originalImageMetaData.width ?? 0;
  const originalHeight = originalImageMetaData.height ?? 0;

  const processedSizesMetaInfo = await Promise.all(
    apiConfig.imageFormats[meta.imageType].reduce(
      (acc: Promise<ApiImageSizeInfo>[], size: ApiImageFormatInfo) => {
        // a cropped size fills its whole box, so it would enlarge the image in a
        // dimension where the box is bigger than the original; a size that is
        // fitted inside its box is enlarged only when both dimensions are bigger
        const enlarges = size.crop
          ? size.width > originalWidth || size.height > originalHeight
          : size.width > originalWidth && size.height > originalHeight;
        if (enlarges) return acc;

        if (size.asJpg) acc.push(createImageSizeJpg(size, image.nanoid, meta));

        if (size.asWebP)
          acc.push(createImageSizeWebP(size, image.nanoid, meta));

        return acc;
      },
      [] as Promise<ApiImageSizeInfo>[]
    )
  );

  const newMeta = {
    ...meta,
    availableSizes: {
      original: {
        width: originalWidth,
        height: originalHeight,
        url: meta.originalFileUrl,
        isJpg: originalImageMetaData.format === "jpeg",
        isWebP: originalImageMetaData.format === "webp",
      },
      ...Object.fromEntries(
        processedSizesMetaInfo.map((sizeMetaInfo) => [
          `${sizeMetaInfo.width}-${sizeMetaInfo.height}-${
            sizeMetaInfo.isWebP ? "webp" : "jpg"
          }`,
          sizeMetaInfo,
        ])
      ),
    },
  };

  await prisma.image.update({
    data: {
      meta: newMeta,
      status: ImageStatus.READY,
    },
    where: {
      id: image.id,
    },
  });
};

const doChores = async () => {
  // !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
  logger.info("Creating prisma client");
  const prisma = createPrismaClient({ connectionLimit: 1 });

  try {
    let count = 0;
    const images = await prisma.image.findMany({
      where: {
        status: ImageStatus.UPLOADED,
      },
      take: 10,
      select: {
        id: true,
        meta: true,
        nanoid: true,
      },
    });

    if (images && images.length > 0) {
      const ids = images.map((image) => image.id);
      logger.info(`Found ${images.length} to process`);
      await prisma.image.updateMany({
        data: {
          status: ImageStatus.PROCESSING,
        },
        where: {
          id: {
            in: ids,
          },
        },
      });
      // each image is handled on its own: one that cannot be converted ends in ERROR
      // and the others of the batch go on
      await Promise.all(
        images.map(async (image) => {
          try {
            await convertImage(prisma, image);
            count += 1;
          } catch (err) {
            logger.error(
              `[WORKER:DbConvertImages]: Image ${image.id} could not be converted. ${(err as Error | undefined)?.name} ${(err as Error | undefined)?.message}`
            );
            try {
              await prisma.image.update({
                data: { status: ImageStatus.ERROR },
                where: { id: image.id },
              });
            } catch (dbError) {
              logger.error(JSON.stringify(dbError));
            }
          }
        })
      );
    }

    logger.info(`[WORKER:DbConvertImages]: Processed ${count} images`);
    logger.info("DbConvertImages: done");
  } catch (Err) {
    logger.error(
      `[WORKER:DbConvertImages]: Failed to run worker. ${(Err as Error).name} ${(Err as Error).message}`
    );
    throw Err;
  } finally {
    await prisma.$disconnect();
    logger.info("Prisma client disconnected");
  }
};

export const run = runJobCli(import.meta.url, "dbConvertImages", doChores);
export { run as convertImages };
