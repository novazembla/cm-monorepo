import { string, object, boolean, mixed } from "yup";

import { activeLanguages } from "~/config";
import { hexColorRule, slugRule } from "~/validation/rules";

export const ModuleTaxonomySchema = object().shape(
  activeLanguages.reduce(
    (acc, lang) => ({
      ...acc,
      [`name_${lang}`]: string().required(),
      [`slug_${lang}`]: slugRule(),
    }),
    {
      hasIcons: boolean(),
      hasReducedVisibility: boolean(),
      hasColor: boolean(),
      collectPrimaryTerm: boolean(),
      isRequired: boolean(),
    }
  )
);

export const ModuleTermSchema = object().shape(
  activeLanguages.reduce(
    (acc, lang) => ({
      ...acc,
      [`name_${lang}`]: string().required(),
      [`slug_${lang}`]: slugRule(),
    }),
    {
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
    }
  )
);
