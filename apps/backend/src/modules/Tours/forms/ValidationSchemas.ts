import { string, object, mixed, type AnyObjectSchema } from "yup";

import { activeLanguages, defaultLanguage } from "~/config";
import {
  galleryImagesRule,
  requiredNumber,
  slugRule,
} from "~/validation/rules";

// a hero image is chosen once the form holds its id
const isImageId = (value: unknown) =>
  !!value && !Number.isNaN(Number(value)) && (value as number) > 0;

// the multilingual fields are named by the active languages, so the form values are not typed by the schema
export const ModuleTourSchemaCreate: AnyObjectSchema = object().shape({
  orderNumber: requiredNumber(),
  // distance: string().required(),
  ...Object.fromEntries(
    activeLanguages.flatMap((lang) => [
      [`title_${lang}`, string().required()],
      [`slug_${lang}`, slugRule()],
      [
        `teaser_${lang}`,
        lang === defaultLanguage
          ? string()
              .nonEmptyHtml({ max: 200 })
              .required("validation.mixed.required")
          : string().html({ max: 200 }),
      ],
      [
        `description_${lang}`,
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
      ],
      [`duration_${lang}`, string()],
      [`distance_${lang}`, string()],
    ])
  ),
});

export const ModuleTourSchemaUpdate: AnyObjectSchema =
  ModuleTourSchemaCreate.concat(
    object().shape({
      // t("validation.owner.required", "Please choose an owner")
      ownerId: requiredNumber({ required: "validation.owner.required" }),
      ...Object.fromEntries(
        activeLanguages.flatMap((lang) => [
          [`duration_${lang}`, string().required()],
          [`distance_${lang}`, string().required()],
          [
            `heroImage_alt_${lang}`,
            lang === defaultLanguage
              ? mixed().when("heroImage", {
                  is: isImageId,
                  then: () => string().required(),
                  otherwise: () => string(),
                })
              : string(),
          ],
          [
            `heroImage_credits_${lang}`,
            lang === defaultLanguage
              ? mixed().when("heroImage", {
                  is: isImageId,
                  then: () => string().required(),
                  otherwise: () => string(),
                })
              : string(),
          ],
        ])
      ),
    })
  );

export const ModuleTourStopCreateSchema: AnyObjectSchema = object().shape({
  // t("validation.slug.chooselocation", "Please choose a location")
  locationId: requiredNumber({
    required: "validation.slug.chooselocation",
    type: "validation.slug.chooselocation",
  }),
  path: string(),
  ...Object.fromEntries(
    activeLanguages.flatMap((lang) => [
      [`title_${lang}`, string().required()],
      [
        `teaser_${lang}`,
        lang === defaultLanguage
          ? string()
              .nonEmptyHtml({ max: 200 })
              .required("validation.mixed.required")
          : string().html({ max: 200 }),
      ],
      [
        `description_${lang}`,
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
      ],
    ])
  ),
});

export const ModuleTourStopUpdateSchema: AnyObjectSchema =
  ModuleTourStopCreateSchema.concat(
    object().shape({
      images: galleryImagesRule(),
      ...Object.fromEntries(
        activeLanguages.flatMap((lang) => [
          [
            `heroImage_alt_${lang}`,
            lang === defaultLanguage
              ? mixed().when("heroImage", {
                  is: isImageId,
                  then: () => string().required(),
                  otherwise: () => string(),
                })
              : string(),
          ],
          [
            `heroImage_credits_${lang}`,
            lang === defaultLanguage
              ? mixed().when("heroImage", {
                  is: isImageId,
                  then: () => string().required(),
                  otherwise: () => string(),
                })
              : string(),
          ],
        ])
      ),
    })
  );
