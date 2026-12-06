import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "~/components/ui/ConfirmDialog";
import { getMultilangValue } from "~/utils/translationHelper";
import { useAuthentication } from "./useAuthentication";

type SlugValue = Record<string, string> | string | null | undefined;
type Save = (onSaved: (slug: SlugValue) => void) => Promise<void>;

/**
 * The Preview button of an update screen. The preview shows only saved
 * content, so with unsaved changes the button first asks whether to save: "Save
 * and preview" runs the screen's own save and opens the preview of the saved
 * record only when that save succeeded. The tab is opened in the click on that
 * button, before the save, so popup blockers allow it.
 *
 * The screen's save reports a success through the `onSaved` it is given, with
 * the slug as saved; each preview keeps its own answer.
 */
export const usePreviewWithSave = ({
  isDirty,
  pathPrefix,
  slug,
}: {
  isDirty: boolean;
  pathPrefix: string;
  slug: SlugValue;
}) => {
  const { t } = useTranslation();
  const [, { openPreview }] = useAuthentication();
  const [pendingSave, setPendingSave] = useState<Save | null>(null);

  const requestPreview = (save: Save) => {
    if (isDirty) setPendingSave(() => save);
    else void openPreview(`${pathPrefix}/${getMultilangValue(slug)}`);
  };

  const saveAndPreview = () => {
    const save = pendingSave;
    setPendingSave(null);
    if (!save) return;
    void openPreview(async () => {
      const result: { slug: string | null } = { slug: null };
      await save((saved) => {
        result.slug = getMultilangValue(saved);
      });
      return result.slug === null ? null : `${pathPrefix}/${result.slug}`;
    });
  };

  const previewDialog = (
    <ConfirmDialog
      isOpen={pendingSave !== null}
      title={t("module.previewunsaved.title", "Unsaved changes")}
      message={t(
        "module.previewunsaved.message",
        "The preview shows only saved content. Save now and open the preview?"
      )}
      yesLabel={t("module.button.savepreview", "Save and preview")}
      onNo={() => setPendingSave(null)}
      onYes={saveAndPreview}
    />
  );

  return { requestPreview, previewDialog };
};
