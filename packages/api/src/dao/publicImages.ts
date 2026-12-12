import {
  ImageStatus,
  SHARE_RULE_REASON,
  readsPublishedOnly,
} from "@culturemap/core";
import type { AppAbility, AppSubjectName } from "@culturemap/core";

import type { Prisma } from "../generated/prisma/client.js";

import { daoSharedGetTranslatedSelectColumns } from "./shared.js";

/**
 * Images a visitor is never served: failed ones and those in the trash. Images still on their way
 * (uploaded, processing, retrying) and ready ones stay, so a fresh upload shows once converted.
 */
export const imageStatusesHiddenFromPublic: ImageStatus[] = [
  ImageStatus.ERROR,
  ImageStatus.TRASHED,
  ImageStatus.DELETED,
];

type ShownImages = Prisma.ImageWhereInput | undefined;

/** the relations from an image back to the records that use it, per subject of an edit link */
const usedBy = {
  Location: ["heroImageLocations", "locations"],
  Event: ["heroImageEvents", "events"],
} as const;

/**
 * The images a reader of `model` is served, as a `where` on the image; `undefined` when the reader
 * gets every image. A visitor, and a reader of published records only, never get failed images.
 * An editor and a contributor keep every image, so they can see a failed one and remove it. The
 * holder of an edit link reads every other record as a visitor does and keeps every image of the
 * one shared record (the grant of an edit link also covers other records of the same kind, so the
 * grant alone cannot tell them apart).
 */
export const shownImagesWhere = (
  ability: AppAbility,
  model: AppSubjectName
): ShownImages => {
  const notFailed = {
    status: { notIn: imageStatusesHiddenFromPublic },
  };
  const grant = ability.rules.find((rule) => rule.reason === SHARE_RULE_REASON);

  if (grant) {
    const relations = usedBy[grant.subject as keyof typeof usedBy];
    const recordId = (grant.conditions as { id?: number } | undefined)?.id;
    if (!relations || recordId === undefined) return notFailed;

    return {
      OR: [
        notFailed,
        ...relations.map((relation) => ({
          [relation]: { some: { id: recordId } },
        })),
      ],
    };
  }

  return readsPublishedOnly(ability, model) ? notFailed : undefined;
};

/**
 * The `where` of an image relation (a gallery, or a hero image that then reads null), from
 * `shownImagesWhere`. Spread it into the relation's include or select.
 */
export const shownImages = (
  shown: ShownImages
): { where?: Prisma.ImageWhereInput } => (shown ? { where: shown } : {});

/** the hero image of a record in a list or a single read; a left-out image reads null */
export const heroImageSelect = (shown: ShownImages) => ({
  ...shownImages(shown),
  select: {
    id: true,
    status: true,
    meta: true,
    cropPosition: true,
    ...daoSharedGetTranslatedSelectColumns(["alt", "credits"]),
  },
});
