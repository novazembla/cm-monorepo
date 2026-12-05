import { useTranslation } from "react-i18next";
import type { AnyObjectSchema } from "yup";
import type { MultiLangText } from "~/types/gql";
import {
  FieldMultiLangInput,
  FieldInput,
  FieldRadioOrCheckboxGroup,
  type FieldRadioOrCheckboxGroupOption,
  FieldRow,
  FieldSwitch,
} from "~/components/forms";
import { useModules } from "~/hooks";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";

/** A taxonomy as the taxonomy query returns it. */
export type TaxonomyRecord = {
  id: number;
  name: MultiLangText;
  slug?: MultiLangText;
  hasIcons?: boolean;
  hasReducedVisibility?: boolean;
  hasColor?: boolean;
  isRequired?: boolean;
  collectPrimaryTerm?: boolean;
  termCount?: number;
  modules?: { id: number; key: string }[];
};

export type TaxonomyReadResult = { taxonomy?: TaxonomyRecord };

/** A term as the term query returns it. */
export type TermRecord = {
  id: number;
  name?: MultiLangText;
  slug?: MultiLangText;
  iconKey?: string | null;
  berlinDeKey?: string | null;
  hasReducedVisibility?: boolean;
  color?: string | null;
  colorDark?: string | null;
  taxonomy: TaxonomyRecord;
};

export type TermReadResult = { term?: TermRecord };

export const TaxonomyForm = ({
  taxonomy,
  term,
  validationSchema,
  type,
}: {
  taxonomy?: TaxonomyRecord;
  term?: TermRecord;
  validationSchema: AnyObjectSchema;
  action: "create" | "update";
  type: "taxonomy" | "term";
}) => {
  const { t } = useTranslation();
  const modules = useModules();
  // the term rules depend on the flags of the taxonomy (`when`)
  const ruleValues = {
    hasIcons: !!taxonomy?.hasIcons,
    hasColor: !!taxonomy?.hasColor,
  };

  return (
    <>
      <FieldMultiLangInput
        name="name"
        id="name"
        type="text"
        label={t("module.taxonomies.forms.taxonomy.field.label.name", "Name")}
        validationSchema={validationSchema}
        settings={{
          placeholder: t(
            "module.taxonomies.forms.taxonomy.field.placeholder.name",
            "Taxonomy name"
          ),
        }}
      />
      <FieldMultiLangInput
        name="slug"
        id="slug"
        type="text"
        label={t("module.taxonomies.forms.taxonomy.field.label.slug", "Slug")}
        validationSchema={validationSchema}
        settings={{
          placeholder: t(
            "module.taxonomies.forms.taxonomy.field.placeholder.slug",
            "Slug / URL part"
          ),
        }}
      />

      {type === "taxonomy" && (
        <>
          <FieldRow>
            <FieldRadioOrCheckboxGroup
              id="modules"
              label={t(
                "module.taxonomies.forms.field.modules.label",
                "Active for the following Modules"
              )}
              name="modules"
              type="checkbox"
              // no module is checked yet: the rule asks for at least one
              isRequired={yupIsFieldRequired("modules", validationSchema, {})}
              options={Object.keys(modules).reduce<
                FieldRadioOrCheckboxGroupOption[]
              >((acc, key) => {
                const module = modules[key];
                if (!module.withTaxonomies) return acc;
                acc.push({
                  label: module.name,
                  id: module.id,
                });
                return acc;
              }, [])}
            />
          </FieldRow>
          <FieldRow>
            <FieldSwitch
              name="hasIcons"
              label={t(
                "module.taxonomies.forms.field.hasIcons.label",
                "Show icon key field"
              )}
              defaultChecked={!!taxonomy?.hasIcons}
              colorScheme="wine"
            />
          </FieldRow>
          <FieldRow>
            <FieldSwitch
              name="hasReducedVisibility"
              label={t(
                "module.taxonomies.forms.field.hasReducedVisibilityField.label",
                "Show 'Has reduced Visibility' term toggle"
              )}
              defaultChecked={!!taxonomy?.hasReducedVisibility}
              colorScheme="wine"
            />
          </FieldRow>
          <FieldRow>
            <FieldSwitch
              name="hasColor"
              label={t(
                "module.taxonomies.forms.field.hasColor.label",
                "Show color fields"
              )}
              defaultChecked={!!taxonomy?.hasColor}
              colorScheme="wine"
            />
          </FieldRow>
          <FieldRow>
            <FieldSwitch
              name="collectPrimaryTerm"
              label={t(
                "module.taxonomies.forms.field.collectPrimaryTerm.label",
                "Show primary term select element"
              )}
              defaultChecked={!!taxonomy?.collectPrimaryTerm}
              colorScheme="wine"
            />
          </FieldRow>
          <FieldRow>
            <FieldSwitch
              name="isRequired"
              label={t(
                "module.taxonomies.forms.field.isRequired.label",
                "Selection of at least one term is required"
              )}
              defaultChecked={!!taxonomy?.isRequired}
              colorScheme="wine"
            />
          </FieldRow>
        </>
      )}

      {type === "term" && !!taxonomy?.hasReducedVisibility && (
        <FieldRow>
          <FieldSwitch
            name="hasReducedVisibility"
            label={t(
              "module.taxonomies.forms.field.hasReducedVisibility.label",
              "Term has reduced visibility"
            )}
            defaultChecked={!!term?.hasReducedVisibility}
            colorScheme="wine"
          />
        </FieldRow>
      )}

      {type === "term" && !!taxonomy?.hasIcons && (
        <>
          <FieldRow>
            <FieldInput
              id="iconKey"
              label={t(
                "module.taxonomies.forms.field.iconKey.label",
                "Icon key"
              )}
              name="iconKey"
              type="text"
              isRequired={yupIsFieldRequired(
                "iconKey",
                validationSchema,
                ruleValues
              )}
              settings={{
                placeholder: "icon-abc",
              }}
            />
          </FieldRow>
          <FieldRow>
            <FieldInput
              id="berlinDeKey"
              label={t(
                "module.taxonomies.forms.field.berlinDeKey.label",
                "Berlin.de Barrierefreiheit ID"
              )}
              name="berlinDeKey"
              type="number"
              isRequired={yupIsFieldRequired(
                "berlinDeKey",
                validationSchema,
                ruleValues
              )}
              settings={{
                placeholder: "1",
              }}
            />
          </FieldRow>
        </>
      )}

      {type === "term" && !!taxonomy?.hasColor && (
        <>
          <FieldRow>
            <FieldInput
              id="color"
              label={t(
                "module.taxonomies.forms.field.color.label",
                "Color (light)"
              )}
              name="color"
              type="text"
              isRequired={yupIsFieldRequired(
                "color",
                validationSchema,
                ruleValues
              )}
              settings={{
                placeholder: "#ab56cd",
              }}
            />
          </FieldRow>
          <FieldRow>
            <FieldInput
              id="colorDark"
              label={t(
                "module.taxonomies.forms.field.colorDark.label",
                "Color (dark)"
              )}
              name="colorDark"
              type="text"
              isRequired={yupIsFieldRequired(
                "colorDark",
                validationSchema,
                ruleValues
              )}
              settings={{
                placeholder: "#6686cd",
              }}
            />
          </FieldRow>
        </>
      )}
    </>
  );
};
