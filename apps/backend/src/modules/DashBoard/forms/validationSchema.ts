import { string, object, array, mixed, type AnyObjectSchema } from "yup";
import { activeLanguages, defaultLanguage } from "~/config";
import { requiredItem } from "~/validation/rules";

// the language keys come from the active languages, so the schema cannot name its fields
export const ModuleDashboardSchema: AnyObjectSchema = object().shape({
  ...Object.fromEntries(
    activeLanguages.map((lang) => [
      `missionStatement_${lang}`,
      lang === defaultLanguage
        ? string()
            .nonEmptyHtml({ max: 250 })
            .required("validation.mixed.required")
        : string().html({ max: 250 }),
    ])
  ),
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
});
