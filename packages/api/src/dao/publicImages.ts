import {
  CONTENT_SUBJECTS,
  ImageStatus,
  PublishStatus,
  SHARE_RULE_REASON,
  isShareAbility,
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

const notFailed: Prisma.ImageWhereInput = {
  status: { notIn: imageStatusesHiddenFromPublic },
};

/**
 * The images the shared record of an edit link uses (its hero and its gallery), or `undefined`
 * for a caller without an edit link.
 */
const sharedRecordImages = (
  ability: AppAbility
): Prisma.ImageWhereInput | undefined => {
  const grant = ability.rules.find((rule) => rule.reason === SHARE_RULE_REASON);
  if (!grant) return undefined;

  const relations = usedBy[grant.subject as keyof typeof usedBy];
  const recordId = (grant.conditions as { id?: number } | undefined)?.id;
  if (!relations || recordId === undefined) return undefined;

  return {
    OR: relations.map((relation) => ({
      [relation]: { some: { id: recordId } },
    })),
  };
};

/**
 * The images a reader of `model` is served in the records he reads, as a `where` on the image;
 * `undefined` when the reader gets every image. A visitor, and a reader of published records only,
 * never get failed images. An editor and a contributor keep every image, so they can see a failed
 * one and remove it. The holder of an edit link reads every other record as a visitor does and
 * keeps every image of the one shared record (the grant of an edit link also covers other records
 * of the same kind, so the grant alone cannot tell them apart).
 */
export const shownImagesWhere = (
  ability: AppAbility,
  model: AppSubjectName
): ShownImages => {
  if (isShareAbility(ability)) {
    const shared = sharedRecordImages(ability);
    return shared ? { OR: [notFailed, shared] } : notFailed;
  }

  return readsPublishedOnly(ability, model) ? notFailed : undefined;
};

/**
 * True for a reader who gets published content only: no login, or a role that reads published
 * records of every kind and nothing more. An edit link reads like that, besides its shared record.
 */
const isVisitor = (ability: AppAbility): boolean =>
  isShareAbility(ability) ||
  CONTENT_SUBJECTS.every(({ subject }) => readsPublishedOnly(ability, subject));

const published = { some: { status: PublishStatus.PUBLISHED } };
/** a stop is public when its tour and its location are published */
const publishedStops = {
  some: {
    tour: { status: PublishStatus.PUBLISHED },
    location: { status: PublishStatus.PUBLISHED },
  },
};

const usedByPublished: Prisma.ImageWhereInput[] = [
  { heroImageEvents: published },
  { events: published },
  { heroImageLocations: published },
  { locations: published },
  { heroImageTours: published },
  { heroImagePages: published },
  { heroImageTourStops: publishedStops },
  { tourStops: publishedStops },
];

/**
 * The images the image list answers to a caller, as a `where` on the image; `undefined` for a
 * caller who reads every image (contributor, editor, administrator). A visitor is served the
 * images that a published record uses, as a hero or in a gallery, and never one that failed or is
 * in the trash. The user profile images are not shown on the site, so a visitor gets none. The
 * holder of an edit link also gets every image of the shared record.
 */
export const listedImagesWhere = (
  ability: AppAbility
): Prisma.ImageWhereInput | undefined => {
  if (!isVisitor(ability)) return undefined;

  const shared = sharedRecordImages(ability);
  const listed: Prisma.ImageWhereInput = {
    AND: [notFailed, { OR: usedByPublished }],
  };

  return shared ? { OR: [shared, listed] } : listed;
};

/**
 * The images that a visitor may ask about without proof, as a `where` on the image: the ones a
 * published record uses (a processing one turns ready) and, for the holder of an edit link, the
 * ones of the shared record.
 */
export const usedImagesWhere = (
  ability: AppAbility
): Prisma.ImageWhereInput => {
  const shared = sharedRecordImages(ability);

  return { OR: [...(shared ? [shared] : []), ...usedByPublished] };
};

/**
 * The images whose status a caller may ask for, as a `where` on the image; `undefined` for a
 * caller who reads every image. A visitor asks for an image that a published record uses, in any
 * status, and for a suggestion image, which the caller then lets through only when no record
 * uses it and the claim key matches.
 */
export const statusImagesWhere = (
  ability: AppAbility
): Prisma.ImageWhereInput | undefined => {
  if (!isVisitor(ability)) return undefined;

  return { OR: [usedImagesWhere(ability), { type: SUGGESTION_IMAGE_TYPE }] };
};

/** the type of an image that a visitor uploaded for a suggestion and no record has taken over yet */
export const SUGGESTION_IMAGE_TYPE = "suggestion";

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
