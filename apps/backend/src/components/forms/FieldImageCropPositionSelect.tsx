import { useFormContext, Controller } from "react-hook-form";
import { ImageCropPosition } from "@culturemap/core";
import { useTranslation } from "react-i18next";

import { Field } from "@chakra-ui/react";
import Select from "react-select";
import { FieldErrorMessage, flattenErrors } from ".";

import { reactSelectTheme } from "~/theme";

export const FieldImageCropPositionSelect = ({
  cropPosition,
  name,
}: {
  name: string;
  cropPosition: ImageCropPosition;
}) => {
  const { t } = useTranslation();

  const id = name;

  const label = t("image.cropPosition.select.label", "Image crop position");

  const {
    formState: { errors },
    control,
    setValue,
    register,
  } = useFormContext();

  const options = [
    {
      value: ImageCropPosition.CENTER,
      label: t("image.cropPosition.center", "Centered"),
    },
    {
      value: ImageCropPosition.TOP,
      label: t("image.cropPosition.top", "Top"),
    },
    {
      value: ImageCropPosition.RIGHT,
      label: t("image.cropPosition.right", "Right"),
    },
    {
      value: ImageCropPosition.BOTTOM,
      label: t("image.cropPosition.bottom", "Bottom"),
    },
    {
      value: ImageCropPosition.LEFT,
      label: t("image.cropPosition.left", "Left"),
    },
  ];

  const flattenedErrors = flattenErrors(errors);

  return (
    <Field.Root id={id} invalid={!!flattenedErrors[name]?.message} required>
      <Field.Label htmlFor={id} mb="0.5">
        {label}
        <Field.RequiredIndicator />
      </Field.Label>

      <Controller
        name={`${name}_select`}
        control={control}
        render={({ field }) => (
          <Select
            styles={{
              control: (styles: any /*, state: any */) => ({
                ...styles,
                borderColor: "var(--chakra-colors-gray-400)",
              }),
            }}
            defaultValue={
              options.find((v) => v.value === cropPosition) ??
              ImageCropPosition.CENTER
            }
            {...field}
            options={options}
            onChange={(value: any) => {
              setValue(name, value.value);
            }}
            placeholder={t(
              "image.cropPosition.select.placeholder",
              "Please choose a crop position"
            )}
            theme={reactSelectTheme}
          />
        )}
      />

      <input
        type="hidden"
        defaultValue={
          (options.find((v) => v.value === cropPosition) ??
            ImageCropPosition.CENTER) as number
        }
        {...register(name)}
      />

      {/* 
      <Controller
        control={control}
        name={name}
        render={({ field: { onChange, onBlur, value, name, ref } }) => (
          <Select
            onBlur={onBlur}
            onChange={onChange}
            isRequired
            defaultValue={cropPosition ?? 0}
            valid={!flattenedErrors[name]?.message ? "valid" : undefined}
            
            size="md"
            ref={ref}
          >
            {options &&
              options.map((option, i) => (
                <option key={`${id}-o-${i}`} value={option.value}>
                  {option.label}
                </option>
              ))}
          </Select>
        )}
      /> */}

      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};

export default FieldImageCropPositionSelect;
