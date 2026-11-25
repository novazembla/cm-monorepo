import { PublishStatus } from "@culturemap/core";

type WarmFrontendCacheOptions = {
  /** Status of the record when the screen loaded it (before the save). */
  statusBefore: number | null | undefined;
  /** Status of the record after the save, as the API stored it. */
  statusAfter: number | null | undefined;
};

/**
 * Requests the public frontend URLs of a saved record so the site renews its cached pages.
 * It only runs when the record was published before the save or is published after it,
 * so unpublishing a record refreshes the site too. A failed request is logged and does not
 * fail the save.
 */
export const warmFrontendCache = async (
  urls: string[],
  { statusBefore, statusAfter }: WarmFrontendCacheOptions
) => {
  const wasPublished = Number(statusBefore) === PublishStatus.PUBLISHED;
  const isPublished = Number(statusAfter) === PublishStatus.PUBLISHED;
  if (!wasPublished && !isPublished) return;

  try {
    await Promise.all(urls.map((url) => fetch(url, { method: "GET" })));
  } catch (err: any) {
    console.error(err);
  }
};
