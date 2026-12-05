import { useRef, useEffect, useState } from "react";
import { useFormContext, Controller } from "react-hook-form";

import { NumberInput, Field } from "@chakra-ui/react";

import { FieldErrorMessage, flattenErrors } from ".";

export interface FieldNumberSettings {
  onChange?: (value: number) => void;
  rows?: number;
  required?: boolean;
  autoComplete?: string;
  min?: number;
  max?: number;
  precision?: number;
  step?: number;
  key?: string;
  name?: string;
  icon?: React.ReactNode;
  placeholder?: string;
  helpText?: string;
  defaultValue?: string | number;
  value?: string | number;
  valid?: boolean;
}

const format = (
  val: string | number | undefined,
  precision: number | undefined
): string | number | undefined => {
  let num = val;

  if (Number.isNaN(val)) return "0.00";

  if (precision && precision > 0) {
    if (typeof num === "number") num = num.toFixed(precision);

    if (typeof num === "string" && num.indexOf(".") > -1) {
      const parts = num.split(".");
      if (parts.length > 1 && parts[1].length === 1) {
        parts[1] = `${parts[1]}0`;
      }
      num = parts.join(".");
    }
  }

  return num;
};

const formatDefaultValue = (
  val: string | number | undefined,
  settings: number | undefined
): string => {
  let defaultValue = format(val, settings);

  if (
    typeof defaultValue !== "undefined" &&
    defaultValue !== null &&
    typeof defaultValue !== "string"
  )
    defaultValue = defaultValue.toString();

  if (!defaultValue) return "";

  return defaultValue;
};

export const FieldNumberInput = ({
  settings,
  id,
  label,
  name,
  isRequired,
  isDisabled,
}: {
  settings?: FieldNumberSettings;
  id: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  label: string;
  name: string;
}) => {
  const fieldRef = useRef<HTMLInputElement | null>(null);

  const [fieldValue, setFieldValue] = useState(
    formatDefaultValue(settings?.defaultValue, settings?.precision)
  );

  useEffect(() => {
    if (typeof settings?.value !== "undefined")
      setFieldValue(formatDefaultValue(settings?.value, settings?.precision));
  }, [settings?.value, settings?.precision]);

  const {
    formState: { errors },
    setValue,
    getValues,
    control,
    trigger,
  } = useFormContext();

  const onChangeHandler = (value: number) => {
    settings?.onChange?.call(null, value);
  };

  // browser auto fill and form initation might be at the wrong times
  // if this happens the "hook forms" does not register the auto filled
  // value and the field does not validate successfully despite being
  // (visibly) filled.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the auto-fill poll starts once on mount
  useEffect(() => {
    const interval = setInterval(() => {
      if (fieldRef.current?.value) {
        setValue(name, fieldRef.current.value);
        clearInterval(interval);
      }
    }, 100);

    return () => {
      clearInterval(interval);
    };
  }, []);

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
      <Controller
        control={control}
        name={name}
        // render={({ field: { onChange, onBlur, value, ref } }) => {
        render={({ field: { ref, ...restField } }) => {
          return (
            <NumberInput.Root
              name={restField.name}
              value={
                typeof settings?.value !== "undefined"
                  ? (format(fieldValue, settings?.precision) as string)
                  : undefined
              }
              defaultValue={fieldValue}
              max={
                typeof settings?.max !== "undefined" ? settings.max : undefined
              }
              min={
                typeof settings?.min !== "undefined" ? settings.min : undefined
              }
              step={
                typeof settings?.step !== "undefined"
                  ? settings.step
                  : undefined
              }
              // the decimal separator is always a point, whatever the UI language
              locale="en-US"
              formatOptions={{
                useGrouping: false,
                ...(typeof settings?.precision !== "undefined"
                  ? {
                      minimumFractionDigits: settings.precision,
                      maximumFractionDigits: settings.precision,
                    }
                  : {}),
              }}
              allowOverflow={!(settings?.min || settings?.max)}
              clampValueOnBlur={!!(settings?.min || settings?.max)}
              onValueChange={({ value, valueAsNumber }) => {
                setFieldValue(value);
                restField.onChange(valueAsNumber);
                onChangeHandler(valueAsNumber);
              }}
            >
              <NumberInput.Input
                ref={(e: HTMLInputElement) => {
                  ref(e);
                  fieldRef.current = e; // you can still assign to ref
                }}
                placeholder={settings?.placeholder}
                onBlur={() => {
                  // weirdly restField.onBlur()
                  // sets the field value to undefined
                  // and then the validation fails.
                  // so we have to store it for the moment
                  const v = getValues(restField.name);
                  restField.onBlur();

                  // and reset the value and retrigger the validation again.
                  setValue(restField.name, v);
                  // the validation runs in the background; the handler does not wait for it
                  void trigger(restField.name);

                  onChangeHandler(v);
                }}
              />
            </NumberInput.Root>
          );
        }}
      />
      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};
