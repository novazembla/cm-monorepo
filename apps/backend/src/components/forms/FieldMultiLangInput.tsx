import type { ChangeEventHandler, ChangeEvent } from "react";
import { useFormContext } from "react-hook-form";

import { Input, chakra, Flex, Field } from "@chakra-ui/react";

import { FieldErrorMessage } from "./FieldErrorMessage";
import { TwoColFieldRow } from "./TwoColFieldRow";
import { useConfig } from "~/hooks";
import { FieldRow } from "./FieldRow";
import { flattenErrors } from ".";
import type { AnyObjectSchema } from "yup";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";

export interface FieldMultiLangInputSettings {
  onChange?: ChangeEventHandler;
  required?: boolean;
  autoComplete?: string;
  className?: string;
  placeholder?: string;
  defaultValues?: unknown;
  valid?: boolean;
}

export interface FieldMultiLangInputFieldProps {
  required?: boolean;
  autoComplete?: string;
  name?: string;
  type?: string;
  className?: string;
  placeholder?: string;
  defaultValue?: string;
  valid?: boolean;
}

export const FieldMultiLangInput = ({
  settings,
  id,
  label,
  name,
  type,
  isRequired,
  isDisabled,
  activeLanguages,
  validationSchema,
  requiredValues,
}: {
  settings?: FieldMultiLangInputSettings;
  id: string;
  /** requires every language; without it the star of a language follows the rule of `validationSchema` */
  isRequired?: boolean;
  validationSchema?: AnyObjectSchema | null;
  /** the form state the conditions of the rule are resolved with (`when`) */
  requiredValues?: Record<string, unknown>;
  isDisabled?: boolean;
  label: string;
  name: string;
  type: string;
  activeLanguages?: string[];
}) => {
  const config = useConfig();

  const {
    formState: { errors },
    register,
  } = useFormContext();

  const fieldProps: FieldMultiLangInputFieldProps = {
    type: type,
    autoComplete: "new-password",
  };

  if (settings?.autoComplete) fieldProps.autoComplete = settings?.autoComplete;

  fieldProps.className = settings?.className ?? undefined;

  fieldProps.placeholder = settings?.placeholder ?? undefined;

  const onChangeHandler: ChangeEventHandler = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    settings?.onChange?.call(null, event);
  };

  const flattenedErrors = flattenErrors(errors);
  const defaultValues = settings?.defaultValues as
    | Record<string, string>
    | undefined;
  const content =
    (activeLanguages ?? config.activeLanguages) &&
    (activeLanguages ?? config.activeLanguages).map((lang) => {
      const field_id = `${id}_${lang}`;
      const field_name = `${name}_${lang}`;
      const field_required =
        !!isRequired ||
        yupIsFieldRequired(field_name, validationSchema, requiredValues);
      const { ref, onBlur, onChange } = register(field_id, {
        required: field_required,
      });

      if (defaultValues?.[lang]) fieldProps.defaultValue = defaultValues[lang];

      if (flattenedErrors[field_name]?.message) fieldProps.valid = undefined;

      return (
        <FieldRow key={field_id}>
          <Field.Root
            id={field_id}
            invalid={!!flattenedErrors[field_name]?.message}
            required={!!field_required}
            disabled={!!isDisabled}
          >
            <Flex direction={{ base: "column", mw: "row", t: "column" }}>
              <Field.Label
                htmlFor={field_id}
                mb="0.5"
                w={{ base: "100%", mw: "30%", t: "100%" }}
              >
                {label} (
                <chakra.span textTransform="uppercase">{lang}</chakra.span>)
                <Field.RequiredIndicator />
              </Field.Label>
              <Input
                name={field_name}
                onBlur={(event) => {
                  // the form validates in the background; the handler does not wait for it
                  void onBlur(event);
                  onChangeHandler(event);
                }}
                onChange={(event) => {
                  // the form validates in the background; the handler does not wait for it
                  void onChange(event);
                  onChangeHandler(event);
                }}
                {...fieldProps}
                ref={ref}
              />
              <FieldErrorMessage error={flattenedErrors[field_name]?.message} />
            </Flex>
          </Field.Root>
        </FieldRow>
      );
    });

  const out =
    activeLanguages?.length === 1 ? (
      <FieldRow>{content}</FieldRow>
    ) : (
      <TwoColFieldRow type="multilang">{content}</TwoColFieldRow>
    );

  return out;
};
