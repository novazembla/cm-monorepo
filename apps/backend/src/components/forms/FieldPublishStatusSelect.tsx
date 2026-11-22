import { useFormContext, useWatch, Controller } from "react-hook-form";
import { PublishStatus, PermissionNames } from "@culturemap/core";
import type { AppSubjectName } from "@culturemap/core";
import { useTranslation } from "react-i18next";

import { Field } from "@chakra-ui/react";

import Select from "react-select";

import { FieldErrorMessage, flattenErrors } from ".";
import { useAbility, abilityAllows, useAuthentication } from "~/hooks";
import { reactSelectTheme } from "~/theme";

const SUBJECT_OF_MODULE: Record<string, AppSubjectName> = {
  event: "Event",
  location: "Location",
  tour: "Tour",
  page: "Page",
};

export const FieldPublishStatusSelect = ({
  status,
  module,
  ownerId,
}: {
  status: PublishStatus;
  module: string;
  ownerId: number;
}) => {
  const [appUser] = useAuthentication();
  const ability = useAbility();
  const { t } = useTranslation();

  const name = "status";
  const id = "status";

  const label = t("PublishStatus.select.label", "Publish status");

  const {
    formState: { errors },
    control,
    register,
    setValue,
  } = useFormContext();

  // the stati an import or the system sets are not for those who may not update every record
  const mayChoose = (value: PublishStatus) =>
    abilityAllows(ability, {
      action: "update",
      subject: SUBJECT_OF_MODULE[module],
      record: { ownerId, status: value },
      field: "status",
    });

  const options = [
    {
      value: PublishStatus.SUGGESTION,
      isDisabled: !mayChoose(PublishStatus.SUGGESTION),
      label: t("publish.status.suggestion", "Suggestion"),
    },
    {
      value: PublishStatus.IMPORTED,
      isDisabled: !mayChoose(PublishStatus.IMPORTED),
      label: t("publish.status.imported", "Imported"),
    },
    {
      value: PublishStatus.IMPORTEDWARNINGS,
      isDisabled: !mayChoose(PublishStatus.IMPORTEDWARNINGS),
      label: t("publish.status.importedwarning", "Imported with warning(s)"),
    },
    {
      value: PublishStatus.DRAFT,
      label: t("publish.status.draft", "Draft"),
    },
    {
      value: PublishStatus.FORREVIEW,
      label: t("publish.status.forreview", "For review"),
    },
    {
      value: PublishStatus.REJECTED,
      label: t("publish.status.rejected", "Rejected"),
      disabled: !appUser?.has("editor"),
    },
    {
      value: PublishStatus.PUBLISHED,
      label: t("publish.status.published", "Published"),
      disabled: !appUser?.has("editor"),
    },
    {
      value: PublishStatus.TRASHED,
      label: t("publish.status.trashed", "Trashed"),
      disabled: !(
        appUser?.has("editor") ||
        (appUser?.is("contributor") &&
          appUser?.can(`${module}DeleteOwn` as PermissionNames) &&
          ownerId === appUser.id)
      ),
    },
  ];

  const flattenedErrors = flattenErrors(errors);

  const defaultStatus =
    status === PublishStatus.AUTODRAFT ? PublishStatus.DRAFT : status;

  // the select shows the status held by the form, so a status the API stored
  // after a save (not the one that was chosen) is shown too
  const formStatus = useWatch({ control, name });
  const formStatusNumber =
    formStatus === undefined || formStatus === null || formStatus === ""
      ? defaultStatus
      : Number(formStatus);
  const shownStatus =
    formStatusNumber === PublishStatus.AUTODRAFT
      ? PublishStatus.DRAFT
      : formStatusNumber;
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
            inputId={id}
            styles={{
              control: (styles: any /*, state: any */) => ({
                ...styles,
                borderColor: "var(--chakra-colors-gray-400)",
              }),
            }}
            {...field}
            value={options.find((v) => v.value === shownStatus)}
            placeholder={t(
              "PublishStatus.select.placeholder",
              "Please choose a publish status"
            )}
            options={options}
            onChange={(value: any) => {
              setValue(name, value.value);
            }}
            theme={reactSelectTheme}
          />
        )}
      />

      <input type="hidden" defaultValue={defaultStatus} {...register(name)} />

      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};

export default FieldPublishStatusSelect;
