import { chakra } from "@chakra-ui/react";

import { TwoColFieldRow } from "./TwoColFieldRow";
import { useConfig } from "~/hooks";
import { FieldRow } from "./FieldRow";
import { TextEditorTypes } from "./TextEditor";
import { FieldTextEditor } from "./FieldTextEditor";
import type { AnyObjectSchema } from "yup";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";

export interface FieldMultiLangTextEditorSettings {
  required?: boolean;
  className?: string;
  placeholder?: string;
  defaultValues?: any;
  maxLength?: number;
}

/** @public */
export interface FieldMultiLangTextEditorFieldProps {
  required?: boolean;
  name?: string;
  id?: string;
  type?: string;
  className?: string;
  placeholder?: string;
  defaultValue?: any;
}

export const FieldMultiLangTextEditor = ({
  settings,
  id,
  label,
  name,
  type,
  isRequired,
  // isDisabled,
  size = "small",
  activeLanguages,
  validationSchema,
  requiredValues,
}: {
  settings?: FieldMultiLangTextEditorSettings;
  id: string;
  size?: string;
  /** requires every language; without it the star of a language follows the rule of `validationSchema` */
  isRequired?: boolean;
  validationSchema?: AnyObjectSchema | null;
  /** the form state the conditions of the rule are resolved with (`when`) */
  requiredValues?: Record<string, unknown>;
  isDisabled?: boolean;
  label: string;
  name: string;
  type: TextEditorTypes;
  activeLanguages?: string[];
}) => {
  const config = useConfig();

  return (
    <TwoColFieldRow type="multilang">
      {(activeLanguages ?? config.activeLanguages) &&
        (activeLanguages ?? config.activeLanguages).map((lang: any) => {
          const field_id = `${id ? id : name}_${lang}`;
          const field_name = `${name}_${lang}`;
          const field_required =
            !!isRequired ||
            yupIsFieldRequired(field_name, validationSchema, requiredValues);

          const defaultValue =
            settings?.defaultValues &&
            typeof settings?.defaultValues === "object" &&
            lang in settings.defaultValues
              ? settings.defaultValues[lang]
              : undefined;

          return (
            <FieldRow key={field_id}>
              <FieldTextEditor
                id={field_id}
                type={type}
                name={field_name}
                size={size}
                label={
                  <chakra.span>
                    {label} (
                    <chakra.span textTransform="uppercase">{lang}</chakra.span>)
                  </chakra.span>
                }
                isRequired={field_required}
                ariaLabel={`${label} (${`${lang}`.toUpperCase()})`}
                settings={{
                  className: settings?.className,
                  placeholder: settings?.placeholder,
                  maxLength: settings?.maxLength,
                  defaultValue,
                }}
              />
            </FieldRow>
          );
        })}
    </TwoColFieldRow>
  );
};
