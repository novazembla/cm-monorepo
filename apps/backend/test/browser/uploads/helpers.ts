/**
 * Shared pieces for the upload and image browser tests (not a test file: the browser project collects only
 * *.browser.test.tsx). The upload stub and the file builders live in ../../support/uploads.ts, fixtures and
 * handlers in ../../support/data.ts.
 */
import { expect } from "vitest";
import { page } from "vitest/browser";
import { ImageStatus } from "@culturemap/core";
import type { GqlHandler } from "../../support/apollo";

export { BUG_ASSERT, savedToasts, savedToastsAddedSince } from "../events/fixtures";
export { NO_MAP, leaveGuardArmed, reserveHeaderSpace } from "../locations/helpers";

// English texts of the uploaders and of ApiImage (src/locales/en)
export const PROCESSING = "Image successful uploaded. We are processing it now";
export const UPLOAD_ERROR = "Unfortunately, we could not finish you upload please try again later";
export const DELETE_ERROR = "Unfortunately, we could not process you deletion request please try again later";
export const IMAGE_DROP_TEXT = "Drag & drop an image here, or click to select one";
export const TOO_SMALL = "Chosen file is too small";
export const INVALID_TYPE = "Type of chosen file is not accepted";
export const PROCESSING_FAILED = "The image could unfortunately not be processed. Please try uploading again.";
export const MAPPING_TITLE = "CSV column(s) to database columns mapping";

/** `imageStatus` answers the image as still being processed (keeps the uploader's processing state). */
export const imageStatusStillUploaded: GqlHandler = (v) => ({
  data: { imageStatus: { id: v.id, status: ImageStatus.UPLOADED, meta: {} } },
});

/** The submit button of a screen's sub navigation ("Update" alone; "Update tour stop" etc. are other buttons). */
export const updateButton = () => page.getByRole("button", { name: "Update", exact: true });

/** An image uploader's file input inside `scope` (label "Image", "Image *" when required); only while its slot is empty. */
export const imageInput = (scope: { getByLabelText: typeof page.getByLabelText } = page) => scope.getByLabelText(/^Image\s*\*?$/).first();

/** The CSV uploader's file input: no id (its label points elsewhere), only the stable name `file_dropzone`. */
export const csvInput = async () => {
  await expect.poll(() => document.querySelector('input[name="file_dropzone"]')).toBeTruthy();
  return page.elementLocator(document.querySelector('input[name="file_dropzone"]') as HTMLElement);
};
