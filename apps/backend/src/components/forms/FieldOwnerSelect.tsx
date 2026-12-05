import { useTranslation } from "react-i18next";
import type { AppSubjectName } from "@culturemap/core";

import { FieldSelect } from "./FieldSelect";
import { useAbility, abilityAllows } from "~/hooks";

/**
 * The owner select of the content forms. Only a user who may change the owner of the
 * loaded record can use it (editors and above); an owner without that right sees it disabled.
 */
export const FieldOwnerSelect = ({
  subject,
  record,
  users,
  isRequired,
}: {
  subject: Extract<AppSubjectName, "Event" | "Location" | "Tour" | "Page">;
  record: Record<string, unknown> | null | undefined;
  users: { id: number; firstName: string; lastName: string }[] | undefined;
  /** from the rules of the form: `yupIsFieldRequired("ownerId", validationSchema)` */
  isRequired: boolean;
}) => {
  const { t } = useTranslation();
  const ability = useAbility();

  return (
    <FieldSelect
      name="ownerId"
      id="ownerId"
      label={t("module.forms.field.label.author", "Owner")}
      isRequired={isRequired}
      options={(users ?? []).map((authUser) => ({
        value: authUser.id,
        label: `${authUser.firstName} ${authUser.lastName}`,
      }))}
      isDisabled={
        !abilityAllows(ability, {
          action: "update",
          subject,
          record,
          field: "ownerId",
        })
      }
      settings={{
        defaultValue: record?.ownerId as number | undefined,
        placeholder: t(
          "module.forms.field.placeholder.author",
          "Please choose the owner"
        ),
      }}
    />
  );
};
