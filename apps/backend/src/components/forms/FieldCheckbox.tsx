import React from "react";
import { Checkbox, Flex, Field } from "@chakra-ui/react";
import { CheckboxMark } from "~/components/chakra/CheckboxMark";
import { useFormContext, Controller } from "react-hook-form";

import { FieldErrorMessage, flattenErrors } from ".";

/** @public */
export const FieldCheckbox = ({
  name,
  label,
  isRequired = false,
  isDisabled = false,
  defaultChecked = false,
}: {
  name: string;
  label: string | React.ReactNode;
  isRequired?: boolean;
  isDisabled?: boolean;
  defaultChecked?: boolean;
}) => {
  const {
    control,
    formState: { errors },
  } = useFormContext();

  const flattenedErrors = flattenErrors(errors);

  return (
    <Field.Root
      mt="1"
      required={isRequired}
      disabled={isDisabled}
      invalid={!!flattenedErrors[name]?.message}
    >
      <Flex alignItems="center">
        <Controller
          control={control}
          name={name}
          defaultValue={defaultChecked}
          rules={{ required: isRequired }}
          render={({ field: { onChange, onBlur, value } }) => (
            <Checkbox.Root
              mt="1"
              ids={{ hiddenInput: name, label: `${name}_label` }}
              invalid={!!flattenedErrors[name]?.message}
              required={isRequired}
              disabled={isDisabled}
              checked={!!value}
              onCheckedChange={(event) => onChange(!!event.checked)}
              display="flex"
            >
              <Checkbox.HiddenInput onBlur={onBlur} />
              <Checkbox.Control>
                <CheckboxMark />
              </Checkbox.Control>
              <Checkbox.Label>{label}</Checkbox.Label>
            </Checkbox.Root>
          )}
        />
      </Flex>
      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};
