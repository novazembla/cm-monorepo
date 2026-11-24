import { Alert } from "@chakra-ui/react";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";
import { useTranslation } from "react-i18next";
import { FieldInput, FieldRow } from "~/components/forms";

export const ModuleImportCreateForm = ({
  // data,
  // errors,
  action,
  // validationSchema,
  // setActiveUploadCounter,
}: {
  data?: any;
  errors?: any;
  validationSchema: any;
  action: "create" | "update";
  // biome-ignore lint/complexity/noBannedTypes: the callback is passed on and called with the arguments of whoever sets it
  setActiveUploadCounter?: Function;
}) => {
  const { t } = useTranslation();

  return (
    <>
      {action === "create" && (
        <>
          <Alert.Root borderRadius="lg">
            <AlertIndicator />
            {t(
              "form.info.pleasesafedraft",
              "Please save a draft to unlock further functionality"
            )}
          </Alert.Root>
        </>
      )}
      <FieldRow>
        <FieldInput
          name="title"
          id="title"
          type="text"
          label={t("module.locations.forms.import.field.label.title", "Title")}
          isRequired={true}
          settings={{
            placeholder: t(
              "module.locations.forms.import.field.placeholder.title",
              "Import title"
            ),
          }}
        />
      </FieldRow>
    </>
  );
};
export default ModuleImportCreateForm;
