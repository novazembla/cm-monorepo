import { string, object, number, mixed } from "yup";

import { activeLanguages, defaultLanguage } from "~/config";
import { requiredNumber, slugRule } from "~/validation/rules";

export const ModulePageCreateSchema = object().shape(
  activeLanguages.reduce(
    (acc, lang) => ({
      ...acc,
      [`title_${lang}`]: string().required(),
      [`slug_${lang}`]: slugRule(),
      [`intro_${lang}`]:
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
      [`content_${lang}`]:
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
    }),
    {
      ownerId: number(),
      status: number(),
    }
  )
);

export const ModulePageUpdateSchema = ModulePageCreateSchema.concat(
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
        // t("validation.owner.required", "Please choose an owner")
        ownerId: requiredNumber({ required: "validation.owner.required" }),
        // t("validation.image.required", "Please upload an image")
        // heroImage: mixed().test(
        //   'is-required-image',
        //   'validation.image.required',
        //   (value) => {
        //     return (value && !isNaN(value) && value > 0)
        //   },
        // ),
      } as any
    )
  )
);
