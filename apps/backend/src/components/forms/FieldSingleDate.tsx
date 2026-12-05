// fallow-ignore-file unused-file
import { Field } from "@chakra-ui/react";
import { useFormContext, Controller } from "react-hook-form";

import { FieldErrorMessage, flattenErrors } from ".";
import { SingleDatePicker } from "./SingleDatePicker";

const isValidDate = (d: unknown): boolean => {
  if (Object.prototype.toString.call(d) === "[object Date]") {
    return !Number.isNaN((d as Date).getTime());
  }
  return false;
};

export const FieldSingleDate = ({
  id,
  label,
  name,
  placeholder,
  isRequired,
  defaultValue,
}: {
  id: string;
  isRequired?: boolean;
  label: string;
  name: string;
  placeholder?: string;
  defaultValue?: Date | undefined;
}) => {
  const {
    formState: { errors },
    control,
  } = useFormContext();

  const flattenedErrors = flattenErrors(errors);

  return (
    <Field.Root
      id={id}
      invalid={!!flattenedErrors[name]?.message}
      required={!!isRequired}
    >
      <Field.Label htmlFor={id} mb="0.5">
        {label}
        <Field.RequiredIndicator />
      </Field.Label>

      <Controller
        control={control}
        name={name}
        render={({
          field: { onChange, value /* , onBlur, name, ref */ },
          // fieldState: { invalid, isTouched, isDirty, error },
          // formState,
        }) => {
          const date = isValidDate(value) ? value : defaultValue;
          return (
            <SingleDatePicker
              value={date}
              onChange={onChange}
              label={label}
              placeholder={placeholder}
              id={id}
            />
          );
        }}
      />

      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};
