import isEqual from "lodash/isEqual";

type ImageUpdate = { where: { id: unknown }; data: unknown };
type ImagesData = {
  images?: { set: unknown[]; update: ImageUpdate[] };
};

/**
 * The holder of an edit link may change the texts, crop and order of an image only while no other
 * record uses it, and the API refuses a whole save that edits one that is used elsewhere. The form
 * does not know which those are, so the link holder sends an image's changes only when the user
 * changed them; an unchanged image is sent back as it is.
 */
export const imageChanged = (current: unknown, initial: unknown): boolean =>
  !isEqual(current, initial);

/** The gallery update with the entries of unchanged images left out. */
export const changedImagesOnly = <T extends ImagesData>(
  current: T,
  initial: ImagesData
): T => {
  if (!current.images) return current;

  const before = new Map(
    (initial.images?.update ?? []).map((entry) => [entry.where.id, entry.data])
  );

  return {
    ...current,
    images: {
      ...current.images,
      update: current.images.update.filter(
        (entry) =>
          !before.has(entry.where.id) ||
          imageChanged(entry.data, before.get(entry.where.id))
      ),
    },
  };
};

/** True when a save was refused as a whole by the API because a rule forbids part of it. */
export const isForbiddenAnswer = (errors: unknown): boolean =>
  Array.isArray(errors) &&
  errors.some(
    (error) =>
      (error as { extensions?: { code?: string } })?.extensions?.code ===
      "FORBIDDEN"
  );
