import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useBlocker } from "react-router";

import { ConfirmDialog } from "~/components/ui/ConfirmDialog";

export const FormNavigationBlock = ({
  shouldBlock,
}: {
  shouldBlock: boolean;
}) => {
  const { t } = useTranslation();
  const message = t(
    "form.unsavedchanges",
    "It looks like you've unsaved changes. Leave without saving?"
  );
  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (shouldBlock) {
      window.onbeforeunload = () => message;
    } else {
      window.onbeforeunload = null;
    }
    return () => {
      window.onbeforeunload = null;
    };
  }, [shouldBlock, message]);

  // The form became clean while a navigation was waiting: let it go.
  useEffect(() => {
    if (blocker.state === "blocked" && !shouldBlock) blocker.reset();
  }, [blocker, shouldBlock]);

  // An in-app navigation away from a dirty form asks in the app's own dialog: leaving proceeds,
  // staying keeps the form as it is. Reload and closing the tab keep the browser's own question.
  return (
    <ConfirmDialog
      isOpen={blocker.state === "blocked"}
      title={t("module.previewunsaved.title", "Unsaved changes")}
      message={message}
      yesLabel={t("form.leavewithoutsaving", "Leave without saving")}
      destructive
      onNo={() => blocker.state === "blocked" && blocker.reset()}
      onYes={() => blocker.state === "blocked" && blocker.proceed()}
    />
  );
};
