import { Switch, Flex, chakra, Field } from "@chakra-ui/react";
import { useFormContext, Controller } from "react-hook-form";

import { FieldErrorMessage, flattenErrors } from ".";

export const FieldSwitch = ({
  name,
  label,
  isChecked,
  isRequired = false,
  isReadOnly = false,
  isDisabled = false,
  defaultChecked = false,
  colorScheme,
}: {
  name: string;
  label: string | React.ReactNode;
  isChecked?: boolean;
  isRequired?: boolean;
  isReadOnly?: boolean;
  isDisabled?: boolean;
  defaultChecked?: boolean;
  colorScheme?: string;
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
      readOnly={isReadOnly}
      invalid={!!flattenedErrors[name]?.message}
    >
      <Flex alignItems="center">
        <Controller
          control={control}
          name={name}
          defaultValue={
            typeof defaultChecked === "boolean" ? defaultChecked : false
          }
          render={({ field: { onChange, onBlur, value } }) => {
            return (
              <Switch.Root
                display="flex"
                alignItems="center"
                mt="1"
                disabled={isDisabled}
                checked={
                  typeof isChecked !== "undefined" ? !!isChecked : !!value
                }
                onCheckedChange={(event) => onChange(event.checked)}
                invalid={!!flattenedErrors[name]?.message}
                colorPalette={colorScheme}
                required={isRequired}
                readOnly={isReadOnly}
              >
                <Switch.HiddenInput onBlur={onBlur} />
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                <Switch.Label>
                  <chakra.span fontSize="sm">{label}</chakra.span>
                  <Field.RequiredIndicator />
                </Switch.Label>
              </Switch.Root>
            );
          }}
        />
      </Flex>
      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};
