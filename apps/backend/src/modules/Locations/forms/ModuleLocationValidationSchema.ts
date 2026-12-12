import { string, object, number, mixed, type AnyObjectSchema } from "yup";
import { activeLanguages, defaultLanguage } from "~/config";
import {
  GALLERY_MAX_IMAGES,
  galleryImagesRule,
  latitudeRule,
  longitudeRule,
  requiredNumber,
  slugRule,
} from "~/validation/rules";

// the language keys come from the active languages, so the schema cannot name its fields
export const ModuleLocationCreateSchema: AnyObjectSchema = object().shape({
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
  bluesky: string().url(),
  instagram: string().url(),
  youtube: string().url(),
  website: string().url(),
  agency: string().nullable(),
  ...Object.fromEntries(
    activeLanguages.flatMap((lang) => [
      [`title_${lang}`, string().required()],
      [`slug_${lang}`, slugRule()],
      [`description_${lang}`, string().html({ max: 2000 })],
      [`offers_${lang}`, string().html({ max: 750 })],
      [`accessibilityInformation_${lang}`, string().html({ max: 750 })],
    ])
  ),
  images: galleryImagesRule({ max: GALLERY_MAX_IMAGES }),
});

export const ModuleDataExportCreateSchema: AnyObjectSchema = object().shape({
  title: string().required(),
});

// a stored image is any positive number; the alt text and credits are then required
const isStoredImage = (value: unknown) =>
  !!value && !Number.isNaN(Number(value)) && Number(value) > 0;

export const ModuleLocationUpdateSchema: AnyObjectSchema =
  ModuleLocationCreateSchema.concat(
    object().shape({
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
      ...Object.fromEntries(
        activeLanguages.flatMap((lang) => [
          [
            `heroImage_alt_${lang}`,
            lang === defaultLanguage
              ? mixed().when("heroImage", {
                  is: isStoredImage,
                  then: () => string().required(),
                  otherwise: () => string(),
                })
              : string(),
          ],
          [
            `heroImage_credits_${lang}`,
            lang === defaultLanguage
              ? mixed().when("heroImage", {
                  is: isStoredImage,
                  then: () => string().required(),
                  otherwise: () => string(),
                })
              : string(),
          ],
        ])
      ),
    })
  );

// the holder of an edit link has no owner to choose: the stored owner stays
export const ModuleLocationShareSchema: AnyObjectSchema =
  ModuleLocationUpdateSchema.omit(["ownerId"]);

export const ModuleImportCreateSchema = object().shape({
  title: string().required(),
});

export const ModuleImportUpdateSchema: AnyObjectSchema =
  ModuleImportCreateSchema.concat(
    object().shape({
      status: number().required(),
      // t("validation.file.required", "Please upload a CSV file")
      file: requiredNumber({ required: "validation.file.required" }),
    })
  );
