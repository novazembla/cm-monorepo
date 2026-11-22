import { useFormContext } from "react-hook-form";

import { Flex, Box, Field } from "@chakra-ui/react";

import {
  TextEditor,
  FieldErrorMessage,
  TextEditorTypes,
  flattenErrors,
} from ".";

export interface FieldTextEditorSettings {
  required?: boolean;
  defaultRequired?: boolean;
  className?: string;
  placeholder?: string;
  defaultValue?: any;
  maxLength?: number;
}

export const FieldTextEditor = ({
  settings,
  id,
  label,
  name,
  type,
  isRequired,
  isDisabled,
  size = "small",
  ariaLabel,
}: {
  settings?: FieldTextEditorSettings;
  id: string;
  size?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  label: string | React.ReactNode;
  name: string;
  type: TextEditorTypes;
  ariaLabel?: string;
}) => {
  const {
    formState: { errors },
    register,
    setValue,
  } = useFormContext();

  const flattenedErrors = flattenErrors(errors);

  return (
    <Field.Root
      id={id}
      className={settings?.className}
      invalid={!!flattenedErrors[name]?.message}
      required={!!isRequired}
      disabled={!!isDisabled}
    >
      <Flex direction={{ base: "column", mw: "row", t: "column" }}>
        <Field.Label
          htmlFor={id}
          mb="0.5"
          w={{ base: "100%", mw: "30%", t: "100%" }}
        >
          {label}
          <Field.RequiredIndicator />
        </Field.Label>

        {isDisabled && (
          <Box
            opacity={0.4}
            dangerouslySetInnerHTML={{
              __html: settings?.defaultValue,
            }}
          ></Box>
        )}

        {!isDisabled && (
          <TextEditor
            content={settings?.defaultValue ?? undefined}
            placeholder={settings?.placeholder}
            type={type}
            size={size}
            name={name}
            onChange={(content) => {
              setValue(name, content, { shouldDirty: true });
            }}
            isInvalid={flattenedErrors[name]?.message}
            maxLength={settings?.maxLength}
            ariaLabel={
              ariaLabel ?? (typeof label === "string" ? label : undefined)
            }
          />
        )}
        <input
          {...{ valid: !flattenedErrors[name]?.message ? "valid" : undefined }}
          type="hidden"
          value={settings?.defaultValue}
          {...register(name, {
            required: isRequired,
          })}
        />
      </Flex>
      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};

export default FieldTextEditor;
