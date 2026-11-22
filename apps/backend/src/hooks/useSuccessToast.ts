import { useTranslation } from "react-i18next";
import { toaster } from "~/components/chakra/toasterInstance";

export type AppToastStatus = "success" | "error" | "warning" | "info";

export const useAppToast = (
  defaultTitle: string,
  defaultMsg: string,
  status: AppToastStatus
) => {
  const trigger = (title: string = defaultTitle, msg: string = defaultMsg) => {
    toaster.create({
      type: status,
      title: title,
      description: msg,
      duration: 6000,
      closable: true,
    });
  };

  return trigger;
};

export const useSuccessfullySavedToast = () => {
  const { t } = useTranslation();

  const defaultTitle = t("toast.title.success", "Success!");
  const defaultMsg = t("toast.info.datasaved", "The data has been saved");

  const toast = useAppToast(defaultTitle, defaultTitle, "success");

  const trigger = (title: string = defaultTitle, msg: string = defaultMsg) => {
    toast(title, msg);
  };

  return trigger;
};

export const useSuccessfullyDeletedToast = () => {
  const { t } = useTranslation();

  const defaultTitle = t("toast.title.success", "Success!");
  const defaultMsg = t("toast.info.datadeleted", "The data has been deleted");

  const toast = useAppToast(defaultTitle, defaultTitle, "success");

  const trigger = (title: string = defaultTitle, msg: string = defaultMsg) => {
    toast(title, msg);
  };

  return trigger;
};
