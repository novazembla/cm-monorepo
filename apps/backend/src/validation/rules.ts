/**
 * Rules the admin forms share. The `~/validation` barrel re-exports this file, but the schemas, the field
 * components and `config/settings.ts` import it directly (`~/validation/rules`): the barrel pulls the schema
 * files and the config, which would make an import cycle.
 *
 * yup 1 runs its internal tests first (type, `oneOf`, absence) and the other tests in the order they were
 * added, and the forms show the first message of a field. So `required()` comes first in every rule here,
 * and the rules that follow it skip an empty value.
 */
import { array, boolean, mixed, number, object, string } from "yup";
import {
  activeLanguages,
  defaultLanguage,
} from "~/config/internationalization";
// also registers html(), nonEmptyHtml(), latitude() and longitude()
import { passwordMinimumLength } from "~/config/validation";

export const SLUG_PATTERN = /^[a-z\-\d]+$/;
export const HEX_COLOR_PATTERN = /^#([a-fA-F0-9]{6}|[a-fA-F0-9]{3})$/;

/**
 * An emptied number field counts as no value (left to `required`): "" or white space from a text input,
 * NaN from a number input (`FieldNumberInput` hands react-hook-form `valueAsNumber`, NaN when emptied),
 * null from a record without a value.
 */
export const emptyToUndefined = (value: unknown, original: unknown) =>
  original === null ||
  (typeof original === "string" && original.trim() === "") ||
  (typeof original === "number" && Number.isNaN(original))
    ? undefined
    : value;

/** Required slug: empty says required; otherwise lower-cased and a-z, 0-9 and "-" only. */
export const slugRule = () =>
  string()
    .required()
    .lowercase()
    // t("validation.slug.invalidcharacters", "You can only use A-Z, -, and numbers")
    .matches(SLUG_PATTERN, {
      message: "validation.slug.invalidcharacters",
      excludeEmptyString: true,
    });

/** HEX colour; without `required` an empty value is accepted. */
export const hexColorRule = ({ required }: { required: boolean }) =>
  (required ? string().required() : string()).matches(HEX_COLOR_PATTERN, {
    // t("validation.slug.notahexcolor", "Please provide a valid HEX color (like #a8f or #f9ad9f)")
    message: "validation.slug.notahexcolor",
    excludeEmptyString: true,
  });

/** Password with the minimum length. */
export const passwordRule = (requiredMessage: string) =>
  string().required(requiredMessage).min(passwordMinimumLength);

/** Confirmation: empty says `required`; "do not match" only for a non-empty, different value. */
export const passwordConfirmationRule = (
  passwordField: string,
  messages: { required: string; mismatch: string }
) =>
  string()
    .required(messages.required)
    .test("passwords-match", messages.mismatch, function (value) {
      return !value || value === this.parent?.[passwordField];
    });

/** Required number: empty says the required message; text that is no number says the `type` message. */
export const requiredNumber = (
  messages: { required?: string; type?: string } = {}
) =>
  number()
    .transform(emptyToUndefined)
    // t("validation.number.notANumber", "Please enter a number")
    .typeError(messages.type ?? "validation.number.notANumber")
    .required(messages.required);

/** Latitude / longitude: a required number; 0 is valid, the range is checked by the yup methods. */
export const latitudeRule = (rangeMessage = "validation.number.nolatitude") =>
  requiredNumber().latitude({ errorMessage: rangeMessage });
export const longitudeRule = (rangeMessage = "validation.number.nolongitude") =>
  requiredNumber().longitude({ errorMessage: rangeMessage });

/**
 * "At least one checkbox of the group": the group key fails with `message` when none of the options is
 * checked.
 */
export const requiredChoiceShape = (
  groupKey: string,
  optionKeys: string[],
  // t("validation.array.minOneItem", "Please select at least one item")
  message = "validation.array.minOneItem"
) => ({
  ...Object.fromEntries(optionKeys.map((key) => [key, boolean()])),
  [groupKey]: mixed().when(optionKeys, {
    is: (...checked: unknown[]) => checked.some(Boolean),
    then: () => boolean(),
    otherwise: () => number().typeError(message).required(message),
  }),
});

/** Text that is required in the default language only. */
export const defaultLanguageText = (lang: string) =>
  lang === defaultLanguage ? string().required() : string();

/** A gallery (locations, tour stops): an uploaded image per row; alt text and credits in the default language. */
export const galleryImagesRule = () =>
  array().of(
    object().shape({
      // t("validation.image.required", "Please upload an image")
      id: requiredNumber({
        required: "validation.image.required",
        type: "validation.image.required",
      }),
      ...Object.fromEntries(
        activeLanguages.flatMap((lang) => [
          [`alt_${lang}`, defaultLanguageText(lang)],
          [`credits_${lang}`, defaultLanguageText(lang)],
        ])
      ),
    })
  );

/** A chosen autocomplete item (`{ id, label }`); anything else counts as empty. */
export const requiredItem = (message = "validation.mixed.required") =>
  mixed()
    .transform((value) =>
      value && typeof value === "object" && value.id != null ? value : undefined
    )
    .required(message);
