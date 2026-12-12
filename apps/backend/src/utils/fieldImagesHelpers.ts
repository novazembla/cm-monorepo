import {
  multiLangTranslationsJsonRHFormData,
  multiLangImageMetaRHFormFieldsDataToJson,
} from ".";
import { getAppConfig } from "~/config";
import type { AdminImage } from "~/types/gql";

/** An image as the image fields of a form hold it. */
type FormImage = Record<string, unknown>;

/**
 * `languages` are the languages the form edits (default: all active ones). Texts of other languages are not
 * held by the form and not sent, so a save leaves them as stored.
 */
export const fieldImagesParseIncomingImages = (
  images: AdminImage[] | null | undefined,
  languages?: string[]
): FormImage[] => {
  const config = getAppConfig();
  const editedLanguages = languages ?? config.activeLanguages;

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
            editedLanguages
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
  data: { images?: FormImage[] | null } & Record<string, unknown>,
  languages?: string[]
) => {
  const config = getAppConfig();
  const editedLanguages = languages ?? config.activeLanguages;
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
                editedLanguages
              ),
            },
          })),
        },
      };
    }
  }
  return images;
};
