import { Checkbox, Box, Flex, chakra, Field, Fieldset } from "@chakra-ui/react";
import { CheckboxMark } from "~/components/chakra/CheckboxMark";
import { useFormContext, Controller } from "react-hook-form";
import { MultiLangValue } from "~/components/ui";
import { FieldErrorMessage, flattenErrors } from ".";

export type FieldRadioOrCheckboxGroupOption = {
  label: string;
  id: string | number;
};

/** An option that is always set: shown ticked and disabled, kept out of the form values. */
export type FieldRadioOrCheckboxGroupFixedOption = {
  id: string | number;
  label: any;
  /** a short note why it is set, read out with the checkbox */
  hint?: string;
};

export const FieldRadioOrCheckboxGroup = ({
  id,
  label,
  // type,
  name,
  options,
  defaultValues,
  isRequired,
  isDisabled,
  fixedOption,
}: {
  id: string;
  type: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  label: string | React.ReactNode;
  name: string;
  options: FieldRadioOrCheckboxGroupOption[];
  defaultValues?: any[];
  fixedOption?: FieldRadioOrCheckboxGroupFixedOption;
}) => {
  const {
    formState: { errors },
    control,
  } = useFormContext();

  if ((!options || options.length === 0) && !fixedOption) return <></>;

  const flattenedErrors = flattenErrors(errors);

  return (
    <Field.Root
      id={id}
      invalid={!!flattenedErrors[name]?.message}
      required={!!isRequired}
      disabled={!!isDisabled}
    >
      <Fieldset.Root
        unstyled
        border="1px solid"
        borderColor="gray.400"
        p="2"
        borderRadius="md"
      >
        <Fieldset.Legend unstyled>
          <chakra.span px="2">
            {label}
            {isRequired && <Field.RequiredIndicator />}
          </chakra.span>
        </Fieldset.Legend>

        <Flex flexWrap="wrap">
          {fixedOption && (
            <Box pr="6" mb="2" maxW={{ base: "50%", t: "33.33%", d: "25%" }}>
              <Checkbox.Root
                value={String(fixedOption.id)}
                checked
                disabled
                ids={{
                  root: `${id}_${fixedOption.id}`,
                  hiddenInput: `${id}_${fixedOption.id}_input`,
                  control: `${id}_${fixedOption.id}_control`,
                  label: `${id}_${fixedOption.id}_label`,
                }}
              >
                <Checkbox.HiddenInput
                  aria-describedby={
                    fixedOption.hint
                      ? `${id}_${fixedOption.id}_hint`
                      : undefined
                  }
                />
                <Checkbox.Control>
                  <CheckboxMark />
                </Checkbox.Control>
                <Checkbox.Label>
                  <MultiLangValue json={fixedOption.label} />
                </Checkbox.Label>
              </Checkbox.Root>
              {fixedOption.hint && (
                <chakra.span
                  id={`${id}_${fixedOption.id}_hint`}
                  display="block"
                  fontSize="sm"
                  color="gray.600"
                >
                  {fixedOption.hint}
                </chakra.span>
              )}
            </Box>
          )}
          {(options ?? []).map((option /*, index */) => (
            <Controller
              key={`${name}_${option.id}`}
              control={control}
              name={`${name}_${option.id}`}
              defaultValue={
                defaultValues && defaultValues[`${name}_${option.id}` as any]
              }
              render={({ field: { onChange, onBlur, value /*, ref */ } }) => {
                return (
                  <Checkbox.Root
                    value={String(option.id)}
                    checked={!!value}
                    onCheckedChange={(event) => onChange(!!event.checked)}
                    disabled={!!isDisabled}
                    invalid={!!flattenedErrors[name]?.message}
                    required={!!isRequired}
                    // each checkbox needs its own ids, else all of them share the field's
                    ids={{
                      root: `${id}_${option.id}`,
                      hiddenInput: `${id}_${option.id}_input`,
                      control: `${id}_${option.id}_control`,
                      label: `${id}_${option.id}_label`,
                    }}
                    pr="6"
                    mb="2"
                    maxW={{ base: "50%", t: "33.33%", d: "25%" }}
                  >
                    <Checkbox.HiddenInput onBlur={onBlur} />
                    <Checkbox.Control>
                      <CheckboxMark />
                    </Checkbox.Control>
                    <Checkbox.Label>
                      <MultiLangValue json={option.label} />
                    </Checkbox.Label>
                  </Checkbox.Root>
                );
              }}
            />
          ))}
        </Flex>
        <Box transform="translateY(-10px)">
          <FieldErrorMessage error={flattenedErrors[name]?.message} />
        </Box>
      </Fieldset.Root>
    </Field.Root>
  );
};
