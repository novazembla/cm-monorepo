/**
 * The part of an image's stored `meta` that may leave the API. The rest
 * (server paths such as `originalFilePath` and `uploadFolder`) stays inside.
 * An image whose sizes are not rendered yet has nothing to show: `null`.
 */
export const toPublicImageMeta = (meta: unknown) => {
  const stored = meta as Record<string, any> | null | undefined;

  if (stored && stored.availableSizes) {
    return {
      availableSizes: stored.availableSizes,
      mimeType: stored.mimeType,
      size: stored.size,
      imageType: stored.imageType,
    };
  }

  return null;
};
