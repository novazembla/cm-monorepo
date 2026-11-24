import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useBlocker } from "react-router";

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

  // An in-app navigation away from a dirty form asks the same question with the
  // browser's confirm dialog: leaving proceeds, staying keeps the form as it is.
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm(message)) {
      setTimeout(blocker.proceed, 0);
    } else {
      blocker.reset();
    }
  }, [blocker, message]);

  // The form became clean while a navigation was waiting: let it go.
  useEffect(() => {
    if (blocker.state === "blocked" && !shouldBlock) blocker.reset();
  }, [blocker, shouldBlock]);

  return null;
};
