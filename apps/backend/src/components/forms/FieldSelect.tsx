import React, { ChangeEventHandler } from "react";
import { useFormContext, Controller } from "react-hook-form";

import { VisuallyHidden, Field } from "@chakra-ui/react";

import { FieldErrorMessage, flattenErrors } from ".";
import { SelectCombobox } from "./SelectCombobox";

export interface FieldSelectSettings {
  onChange?: ChangeEventHandler;
  required?: boolean;
  key?: string;
  name?: string;
  className?: string;
  placeholder?: string;
  defaultValue?: any;
  valid?: boolean;
  hideLabel?: boolean;
}

export interface FieldSelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

export const FieldSelect = ({
  settings,
  id,
  label,
  name,
  options,
  isRequired,
  isDisabled,
}: {
  settings?: FieldSelectSettings;
  id: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  label: string;
  name: string;
  options: FieldSelectOption[];
}) => {
  const {
    formState: { errors },
    control,
    setValue,
    register,
  } = useFormContext();

  const flattenedErrors = flattenErrors(errors);

  return (
    <Field.Root
      id={id}
      invalid={!!flattenedErrors[name]?.message}
      required={!!isRequired}
      disabled={!!isDisabled}
    >
      {settings?.hideLabel ? (
        <VisuallyHidden>
          <Field.Label htmlFor={id} mb="0.5">
            {label}
            <Field.RequiredIndicator />
          </Field.Label>
        </VisuallyHidden>
      ) : (
        <Field.Label htmlFor={id} mb="0.5">
          {label}
          <Field.RequiredIndicator />
        </Field.Label>
      )}

      <Controller
        name={`${name}_select`}
        control={control}
        render={({ field }) => (
          <SelectCombobox
            id={id}
            options={options}
            defaultValue={settings?.defaultValue}
            // shown when nothing is chosen and the caller gives no text
            placeholder={settings?.placeholder ?? "Select..."}
            disabled={isDisabled}
            onBlur={field.onBlur}
            onChange={(value) => {
              setValue(name, value, { shouldDirty: true });
            }}
          />
        )}
      />

      <input
        type="hidden"
        defaultValue={settings?.defaultValue}
        {...register(name)}
      />

      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};

export default FieldSelect;
