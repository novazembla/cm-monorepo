import { string, object, array, mixed } from "yup";
import { activeLanguages, defaultLanguage } from "~/config";
import { requiredItem } from "~/validation/rules";

export const ModuleDashboardSchema = object().shape({
  ...activeLanguages.reduce(
    (acc, lang) => ({
      ...acc,
      [`missionStatement_${lang}`]:
        lang === defaultLanguage
          ? string()
              .nonEmptyHtml({ max: 250 })
              .required("validation.mixed.required")
          : string().html({ max: 250 }),
    }),
    {
      // a highlight row holds its item's id in `id` (the autocomplete sets it) and the item itself in `item`
      highlights: array()
        .min(1)
        .of(
          object().shape({
            type: string(),
            id: mixed(),
            item: mixed().test(
              "highlight-item",
              "validation.mixed.required",
              function () {
                const id = this.parent?.id;
                return id !== undefined && id !== null && id !== "";
              }
            ),
          })
        ),
      missionStatementPage: requiredItem(),
    }
  ),
});
