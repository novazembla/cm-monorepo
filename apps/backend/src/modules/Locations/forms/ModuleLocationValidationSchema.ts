import { string, object, number, mixed } from "yup";
import { activeLanguages, defaultLanguage } from "~/config";
import {
  galleryImagesRule,
  latitudeRule,
  longitudeRule,
  requiredNumber,
  slugRule,
} from "~/validation/rules";

export const ModuleLocationCreateSchema = object().shape({
  ...activeLanguages.reduce(
    (acc, lang) => ({
      ...acc,
      [`title_${lang}`]: string().required(),
      [`slug_${lang}`]: slugRule(),

      [`description_${lang}`]: string().html({ max: 2000 }),
      [`offers_${lang}`]: string().html({ max: 750 }),
      [`accessibilityInformation_${lang}`]: string().html({ max: 750 }),
    }),
    {
      lat: latitudeRule(),
      lng: longitudeRule(),
      co: string(),
      street1: string().required(),
      street2: string(),
      houseNumber: string().required(),
      city: string().required(),
      postCode: string().required(),
      ownerId: number(),
      status: number(),
      phone1: string(),
      phone2: string(),
      email1: string().email(),
      email2: string().email(),
      facebook: string().url(),
      twitter: string().url(),
      instagram: string().url(),
      youtube: string().url(),
      website: string().url(),
      agency: string().nullable(),
    }
  ),
  images: galleryImagesRule(),
});

export const ModuleDataExportCreateSchema = object().shape({
  title: string().required(),
});

export const ModuleLocationUpdateSchema = ModuleLocationCreateSchema.concat(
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
      {
        // t("validation.image.required", "Please upload an image")
        // heroImage: mixed().test(
        //   'is-required-image',
        //   'validation.image.required',
        //   (value) => {
        //     return (value && !isNaN(value) && value > 0)
        //   },
        // ),
        geoCodingInfo: mixed().nullable(),
        // t("validation.owner.required", "Please choose an owner")
        ownerId: requiredNumber({ required: "validation.owner.required" }),
      } as any
    )
  )
);

export const ModuleImportCreateSchema = object().shape({
  title: string().required(),
});

export const ModuleImportUpdateSchema = ModuleImportCreateSchema.concat(
  object().shape({
    status: number().required(),
    // t("validation.file.required", "Please upload a CSV file")
    file: requiredNumber({ required: "validation.file.required" }),
  })
);
