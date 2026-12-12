import {
  array,
  string,
  object,
  number,
  mixed,
  boolean,
  type AnyObjectSchema,
  type AnySchema,
} from "yup";

import { activeLanguages } from "~/config";
import { htmlToString } from "~/utils/htmlHelpers";
import {
  GALLERY_MAX_IMAGES,
  emptyToUndefined,
  galleryImagesRule,
  latitudeRule,
  longitudeRule,
  requiredNumber,
  slugRule,
} from "~/validation/rules";
import { endIsBeforeBegin } from "./eventDateRows";

/** The event form shows the German fields only, so the hero image rule applies to German. */
export const EVENT_FORM_LANGUAGES = ["de"];

/** The most visible characters the directions may have. */
export const DIRECTIONS_MAX_LENGTH = 2000;

/** A number that may stay empty; text that is no number says the `type` message. */
const optionalNumber = () =>
  number()
    .transform(emptyToUndefined)
    // t("validation.number.notANumber", "Please enter a number")
    .typeError("validation.number.notANumber");

/** A rule that is stricter while the event has an own place; the form keeps checking the rest either way. */
const whenOwnPlace = (then: () => AnySchema, otherwise: () => AnySchema) =>
  mixed().when("hasOwnPlace", { is: true, then, otherwise });

/** The address fields of the own place: required (without leading and trailing blanks) while it is on. */
const ownPlaceText = () =>
  whenOwnPlace(
    () => string().trim().required(),
    () => string()
  );

export const ModuleEventCreateSchema = object().shape({
  title_de: string().required(),
  slug_de: slugRule(),
  description_de: string()
    .nonEmptyHtml({ max: 2000 })
    .required("validation.mixed.required"),
  ownerId: number(),
  isImported: boolean(),
  // t("validation.slug.chooselocation", "Please choose a location")
  locationId: mixed().nullable(),
  status: number(),
  isFree: boolean(),
  // t("validation.slug.ticketFee", "Please state further information regarding the admission fee/costs of the event")
  ticketFee: string(),
  address: string(),
  organiser: string(),
  hasOwnPlace: boolean(),
  street1: ownPlaceText(),
  houseNumber: ownPlaceText(),
  postCode: ownPlaceText(),
  city: ownPlaceText(),
  street2: string(),
  co: string(),
  lat: whenOwnPlace(
    () => latitudeRule(),
    () => optionalNumber().latitude()
  ),
  lng: whenOwnPlace(
    () => longitudeRule(),
    () => optionalNumber().longitude()
  ),
  directions: string().test(
    "max",
    // t("validation.string.max", "This field must be at most {{max}} characters long")
    ({ path }) => ({
      key: "validation.string.max",
      values: { path, max: DIRECTIONS_MAX_LENGTH },
    }),
    // the directions are HTML: only the text a visitor reads counts, not the tags
    (value) =>
      !value || (htmlToString(value) ?? value).length <= DIRECTIONS_MAX_LENGTH
  ),
  facebook: string().url(),
  instagram: string().url(),
  website: string().url(),
  dates: array().of(
    object().shape({
      end: mixed().test(
        "end-not-before-begin",
        // t("validation.dates.endBeforeBegin", "The end must not be before the begin")
        "validation.dates.endBeforeBegin",
        function (end) {
          const begin = (this.parent as { begin?: unknown } | undefined)?.begin;
          if (!(end instanceof Date) || !(begin instanceof Date)) return true;
          if (Number.isNaN(end.getTime()) || Number.isNaN(begin.getTime()))
            return true;
          // the form shows the End time only: an end earlier in the day than the begin is before it,
          // unless it is in the night after the begin, whatever day the stored end carries
          return !endIsBeforeBegin(begin, end);
        }
      ),
    })
  ),
});

// a stored image is any positive number; the alt text and credits are then required
const isStoredImage = (value: unknown) =>
  !!value && !Number.isNaN(Number(value)) && Number(value) > 0;

// the language keys come from the active languages, so the schema cannot name its fields
export const ModuleEventUpdateSchema: AnyObjectSchema =
  ModuleEventCreateSchema.concat(
    object().shape({
      // t("validation.owner.required", "Please choose an owner")
      ownerId: requiredNumber({ required: "validation.owner.required" }),
      images: galleryImagesRule({
        max: GALLERY_MAX_IMAGES,
        languages: EVENT_FORM_LANGUAGES,
      }),
      // t("validation.image.required", "Please upload an image")
      // heroImage: mixed().test(
      //   'is-required-image',
      //   'validation.image.required',
      //   (value) => {
      //     return (value && !isNaN(value) && value > 0)
      //   },
      // ),
      ...Object.fromEntries(
        activeLanguages.flatMap((lang) => [
          [
            `heroImage_alt_${lang}`,
            EVENT_FORM_LANGUAGES.includes(lang)
              ? mixed().when("heroImage", {
                  is: isStoredImage,
                  then: () => string().required(),
                  otherwise: () => string(),
                })
              : string(),
          ],
          [
            `heroImage_credits_${lang}`,
            EVENT_FORM_LANGUAGES.includes(lang)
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
export const ModuleEventShareSchema: AnyObjectSchema =
  ModuleEventUpdateSchema.omit(["ownerId"]);

export const ModuleDataExportCreateSchema: AnyObjectSchema = object().shape({
  title: string().required(),
});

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
