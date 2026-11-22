import { useFormContext } from "react-hook-form";

import { Text, Field } from "@chakra-ui/react";

import { FieldErrorMessage, flattenErrors } from ".";

/** @public */
export const FieldHiddenShow = ({
  id,
  label,
  name,
  defaultValue,
  showValue,
  isRequired,
  isDisabled,
}: {
  id: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  label: string;
  name: string;
  showValue: string;
  defaultValue: string | number;
}) => {
  const {
    formState: { errors },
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
      <Field.Label htmlFor={id} mb="0.5">
        {label}
        <Field.RequiredIndicator />
      </Field.Label>

      <input
        {...{ id, defaultValue, required: isRequired ?? undefined }}
        type="hidden"
        {...register("name", {
          required: isRequired,
        })}
      />
      <Text opacity={isDisabled ? 0.4 : 1}>{showValue}</Text>
      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};

export default FieldHiddenShow;
