import { string, object, number, mixed, type AnyObjectSchema } from "yup";

import { activeLanguages, defaultLanguage } from "~/config";
import { requiredNumber, slugRule } from "~/validation/rules";

// the multilingual fields are named by the active languages, so the form values are not typed by the schema
export const ModulePageCreateSchema: AnyObjectSchema = object().shape({
  ownerId: number(),
  status: number(),
  ...Object.fromEntries(
    activeLanguages.flatMap((lang) => [
      [`title_${lang}`, string().required()],
      [`slug_${lang}`, slugRule()],
      [
        `intro_${lang}`,
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
      ],
      [
        `content_${lang}`,
        lang === defaultLanguage
          ? string().nonEmptyHtml().required("validation.mixed.required")
          : string(),
      ],
    ])
  ),
});

// a hero image is chosen once the form holds its id
const isImageId = (value: unknown) =>
  !!value && !Number.isNaN(Number(value)) && (value as number) > 0;

export const ModulePageUpdateSchema: AnyObjectSchema =
  ModulePageCreateSchema.concat(
    object().shape({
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
