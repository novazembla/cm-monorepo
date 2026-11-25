import { string, object, mixed } from "yup";

import { activeLanguages, defaultLanguage } from "~/config";
import {
  galleryImagesRule,
  requiredNumber,
  slugRule,
} from "~/validation/rules";

export const ModuleTourSchemaCreate = object().shape(
  activeLanguages.reduce(
    (acc, lang) => ({
      ...acc,
      [`title_${lang}`]: string().required(),
      [`slug_${lang}`]: slugRule(),
      [`teaser_${lang}`]:
        lang === defaultLanguage
          ? string()
              .nonEmptyHtml({ max: 200 })
              .required("validation.mixed.required")
          : string().html({ max: 200 }),

      [`description_${lang}`]:
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
      [`duration_${lang}`]: string(),
      [`distance_${lang}`]: string(),
    }),
    {
      orderNumber: requiredNumber(),
      // distance: string().required(),
    }
  )
);

export const ModuleTourSchemaUpdate = ModuleTourSchemaCreate.concat(
  object().shape(
    activeLanguages.reduce(
      (acc: any, lang: any) => ({
        ...acc,
        [`duration_${lang}`]: string().required(),
        [`distance_${lang}`]: string().required(),
        [`heroImage_alt_${lang}`]:
          lang === defaultLanguage
            ? mixed().when("heroImage", {
                is: (value: any) => value && !isNaN(value) && value > 0,
                then: () => string().required(),
                otherwise: () => string(),
              })
            : string(),
        [`heroImage_credits_${lang}`]:
          lang === defaultLanguage
            ? mixed().when("heroImage", {
                is: (value: any) => value && !isNaN(value) && value > 0,
                then: () => string().required(),
                otherwise: () => string(),
              })
            : string(),
      }),
      {
        // t("validation.owner.required", "Please choose an owner")
        ownerId: requiredNumber({ required: "validation.owner.required" }),
      } as any
    )
  )
);

export const ModuleTourStopCreateSchema = object().shape(
  activeLanguages.reduce(
    (acc, lang) => ({
      ...acc,
      [`title_${lang}`]: string().required(),
      [`teaser_${lang}`]:
        lang === defaultLanguage
          ? string()
              .nonEmptyHtml({ max: 200 })
              .required("validation.mixed.required")
          : string().html({ max: 200 }),
      [`description_${lang}`]:
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
    }),
    {
      // t("validation.slug.chooselocation", "Please choose a location")
      locationId: requiredNumber({
        required: "validation.slug.chooselocation",
        type: "validation.slug.chooselocation",
      }),
      path: string(),
    }
  )
);

export const ModuleTourStopUpdateSchema = ModuleTourStopCreateSchema.concat(
  object().shape(
    activeLanguages.reduce(
      (acc: any, lang: any) => ({
        ...acc,
        [`heroImage_alt_${lang}`]:
          lang === defaultLanguage
            ? mixed().when("heroImage", {
                is: (value: any) => value && !isNaN(value) && value > 0,
                then: () => string().required(),
                otherwise: () => string(),
              })
            : string(),
        [`heroImage_credits_${lang}`]:
          lang === defaultLanguage
            ? mixed().when("heroImage", {
                is: (value: any) => value && !isNaN(value) && value > 0,
                then: () => string().required(),
                otherwise: () => string(),
              })
            : string(),
      }),
      { images: galleryImagesRule() } as any
    )
  )
);
