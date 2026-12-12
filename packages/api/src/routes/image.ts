import {
  imageCreate,
  imageGetUploadInfo,
  suggestionImageCreate,
} from "../services/serviceImage.js";
import { sessionApiUser, uploadOwnerId } from "../uploads/createUploadRoute.js";
import { daoShareRecordChanged } from "../dao/shareLink.js";
import type { UploadRouteSpec } from "../uploads/createUploadRoute.js";
import { imageClaimKey } from "../utils/imageClaimKey.js";
import { toPublicImageMeta } from "../utils/imageMeta.js";
import { createImageMetaInfo } from "./shared.js";

const imageDestination = async () => (await imageGetUploadInfo()).path;

const IMAGE_RELATIONS = [
  "heroImageEvents",
  "heroImageLocations",
  "heroImageTours",
  "heroImageTourStops",
  "heroImagePages",
  "locations",
  "events",
  "tourStops",
] as const;

/** the answer of an image upload is the new image row, with the part of its meta that may leave the API */
type ImageAnswer = Omit<Awaited<ReturnType<typeof imageCreate>>, "meta"> & {
  meta: ReturnType<typeof toPublicImageMeta>;
};

const answerOf = (
  image: Awaited<ReturnType<typeof imageCreate>>
): ImageAnswer => ({ ...image, meta: toPublicImageMeta(image.meta) });

export const imageUploadSpec: UploadRouteSpec<ImageAnswer> = {
  kind: "images",
  field: "image",
  access: "session",
  mayUpload: (ability) => ability.can("create", "Image"),
  destination: imageDestination,
  connectWith: { model: "Image", keys: IMAGE_RELATIONS },
  handle: async ({ caller, file, connectWith, keep }) => {
    const image = await imageCreate(
      caller.ability,
      uploadOwnerId(caller),
      file.nanoid,
      createImageMetaInfo(file, "normal"),
      "image",
      connectWith
    );
    keep();

    // a new image on the shared record sends the record to review
    const share = caller.auth?.share;
    if (share) await daoShareRecordChanged(share);

    return answerOf(image);
  },
};

export const profileImageUploadSpec: UploadRouteSpec<ImageAnswer> = {
  kind: "images",
  field: "image",
  access: "session",
  mayUpload: (ability) =>
    ability.can("create", "Image") && ability.can("update", "User"),
  destination: imageDestination,
  connectWith: { model: "Image", keys: [] },
  handle: async ({ caller, file, keep }) => {
    const image = await imageCreate(
      caller.ability,
      sessionApiUser(caller).id,
      file.nanoid,
      createImageMetaInfo(file, "square"),
      "profile"
    );
    keep();
    return answerOf(image);
  },
};

/** the answer of a suggestion image upload also carries the key that lets a suggestion take the image over */
type SuggestionImageAnswer = ImageAnswer & { claimKey: string };

export const suggestionImageUploadSpec: UploadRouteSpec<SuggestionImageAnswer> =
  {
    kind: "images",
    field: "image",
    access: "public",
    destination: imageDestination,
    connectWith: "ignored",
    handle: async ({ file, keep }) => {
      const image = await suggestionImageCreate(
        file.nanoid,
        createImageMetaInfo(file, "normal")
      );
      keep();
      return { ...answerOf(image), claimKey: imageClaimKey(image) };
    },
  };
