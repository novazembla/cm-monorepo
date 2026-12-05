import { string, object, boolean, mixed, type AnyObjectSchema } from "yup";

import { activeLanguages } from "~/config";
import { hexColorRule, slugRule } from "~/validation/rules";

// the multilingual fields are named by the active languages, so the form values are not typed by the schema
export const ModuleTaxonomySchema: AnyObjectSchema = object().shape({
  hasIcons: boolean(),
  hasReducedVisibility: boolean(),
  hasColor: boolean(),
  collectPrimaryTerm: boolean(),
  isRequired: boolean(),
  ...Object.fromEntries(
    activeLanguages.flatMap((lang) => [
      [`name_${lang}`, string().required()],
      [`slug_${lang}`, slugRule()],
    ])
  ),
});

export const ModuleTermSchema: AnyObjectSchema = object().shape({
  hasIcons: boolean(),
  iconKey: mixed().when("hasIcons", {
    is: true,
    then: () => string().required(),
    otherwise: () => string().nullable(),
  }),
  berlinDeKey: string().nullable(),
  hasColor: boolean(),
  color: mixed().when("hasColor", {
    is: true,
    then: () => hexColorRule({ required: true }),
    otherwise: () => string().nullable(),
  }),
  colorDark: mixed().when("hasColor", {
    is: true,
    then: () => hexColorRule({ required: false }),
    otherwise: () => string().nullable(),
  }),
  ...Object.fromEntries(
    activeLanguages.flatMap((lang) => [
      [`name_${lang}`, string().required()],
      [`slug_${lang}`, slugRule()],
    ])
  ),
});
