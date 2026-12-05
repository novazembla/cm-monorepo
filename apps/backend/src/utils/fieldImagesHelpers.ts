import {
  multiLangTranslationsJsonRHFormData,
  multiLangImageMetaRHFormFieldsDataToJson,
} from ".";
import { getAppConfig } from "~/config";
import type { AdminImage } from "~/types/gql";

/** An image as the image fields of a form hold it. */
type FormImage = Record<string, unknown>;

export const fieldImagesParseIncomingImages = (
  images: AdminImage[] | null | undefined
): FormImage[] => {
  const config = getAppConfig();

  if (!images) return [];

  if (Array.isArray(images))
    return images.reduce<FormImage[]>((acc, img) => {
      try {
        acc.push({
          id: img.id,
          status: img.status,
          meta: img.meta,
          ...multiLangTranslationsJsonRHFormData(
            img,
            ["alt", "credits"],
            config.activeLanguages
          ),
        });
      } catch {
        // silence is golden
      }
      return acc;
    }, []);

  return [];
};

export const fieldImagesRFHFormDataToData = (
  data: { images?: FormImage[] | null } & Record<string, unknown>
) => {
  const config = getAppConfig();
  let images = {};
  if (data.images && Array.isArray(data.images) && data.images.length > 0) {
    const configuredImages = data.images.filter((image) => image.id);
    if (configuredImages && configuredImages.length > 0) {
      images = {
        images: {
          set: configuredImages.map((image) => ({
            id: image.id,
          })),
          update: configuredImages.map((image, index) => ({
            where: {
              id: image.id,
            },
            data: {
              orderNumber: index,
              ...multiLangImageMetaRHFormFieldsDataToJson(
                image,
                ["alt", "credits"],
                config.activeLanguages
              ),
            },
          })),
        },
      };
    }
  }
  return images;
};
