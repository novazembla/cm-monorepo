import { useTranslation } from "react-i18next";

import { AlertBox } from "~/components/ui/AlertBox";

/** In share mode, after a save: the entry is not online until someone has looked at it. */
export const ShareReviewNotice = () => {
  const { t } = useTranslation();
  return (
    <div role="status">
      <AlertBox
        status="success"
        title={t(
          "share.notice.review.title",
          "Thank you, your changes are saved"
        )}
        description={t(
          "share.notice.review.text",
          "The entry now waits for review. It goes online again once the editors have checked it."
        )}
      />
    </div>
  );
};

/** For editors: the last change to this record was saved through an edit link. */
export const ShareSavedNotice = () => {
  const { t } = useTranslation();
  return (
    <AlertBox
      status="info"
      title={t("share.notice.saved.title", "Changed through an edit link")}
      description={t(
        "share.notice.saved.text",
        "The last change to this entry was saved by someone with an edit link. Please check it before you publish."
      )}
    />
  );
};

/** In share mode: the API refused the save, most likely because of an image that other entries use too. */
export const ShareImageRefusedNotice = () => {
  const { t } = useTranslation();
  return (
    <AlertBox
      status="error"
      title={t("share.notice.refused.title", "The changes could not be saved")}
      description={t(
        "share.notice.refused.text",
        "An image that is also used elsewhere can only be removed here, not edited. Please undo your changes to its texts, crop or order, or remove the image, and save again."
      )}
    />
  );
};
