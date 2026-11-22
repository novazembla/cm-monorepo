import httpStatus from "http-status";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { AppSubjectName } from "@culturemap/core";

import { ApiError } from "../utils/ApiError";
import { logger } from "../services/serviceLogging";

/**
 * What a client may send into the relation inputs of a write. Every object is
 * strict: a key that is not listed is rejected, never dropped, so a request
 * the admin app and the public site do not send fails as a whole. After a
 * successful check the layer writes the original input, never the parsed copy.
 *
 * This file is plain data and Zod, synchronous, and never asks the database;
 * the checks that need rows live in `link.ts`.
 */

const id = z.int();
const ref = z.strictObject({ id });

/** Prisma takes one reference or a list of them */
const refs = z.union([ref, z.array(ref)]);

/** the text columns of an image, whatever the languages: read from the model, not from the configuration */
const imageTextKeys = Object.values(Prisma.ImageScalarFieldEnum).filter((key) =>
  /^(alt|credits)_/.test(key)
);

/** what a form may change on an image: its texts and its crop */
const imageMetaUpdate = z
  .strictObject({
    ...Object.fromEntries(imageTextKeys.map((key) => [key, z.string()])),
    cropPosition: z.int(),
  })
  .partial();

const dateValue = z.union([z.string(), z.date()]);

const newDate = z.strictObject({
  date: dateValue,
  begin: dateValue,
  end: dateValue,
});

/** the shapes of the relation inputs, shared by the models that have the relation */
export const relation = {
  /** a list of rows: any subset of connect, set and disconnect by id */
  toMany: () =>
    z.strictObject({ connect: refs, set: refs, disconnect: refs }).partial(),

  /** a list of rows that a new record is only connected to */
  connectOnly: () => z.strictObject({ connect: refs }).partial(),

  /** one row: connect by id or let go of it */
  toOne: () =>
    z.strictObject({ connect: ref, disconnect: z.literal(true) }).partial(),

  /** a hero image: connect by id, change its texts and crop */
  heroImage: () =>
    z
      .strictObject({
        connect: ref,
        disconnect: z.literal(true),
        update: imageMetaUpdate,
      })
      .partial(),

  /** a gallery: connect, set and disconnect by id, change texts and order of its images */
  images: () =>
    z
      .strictObject({
        connect: refs,
        set: refs,
        disconnect: refs,
        update: z.array(
          z.strictObject({
            where: ref,
            data: imageMetaUpdate.extend({ orderNumber: z.int() }).partial(),
          })
        ),
      })
      .partial(),

  /** the dates of an event, which belong to it alone */
  eventDates: () =>
    z
      .strictObject({
        create: z.array(newDate),
        update: z.array(
          z.strictObject({ where: ref, data: newDate.partial() })
        ),
        deleteMany: z.array(ref),
      })
      .partial(),
};

export type RelationAction = "create" | "update";

/**
 * What a caller needs to link to a row (`assertCanLink`): the action on the
 * target. A target that follows a parent row (a tour stop follows its tour) is
 * judged by the parent.
 */
export interface LinkRule {
  /** the Prisma model that is linked to */
  target: Prisma.ModelName;
  /** the subject of the rules that decide */
  subject: AppSubjectName;
  action: "read" | "update";
  /** the row of the target is judged through the row it belongs to */
  parent?: {
    column: string;
    target: Prisma.ModelName;
    subject: AppSubjectName;
  };
  /** a relation to one row: the column of the stored row that holds its id */
  column?: string;
  /** the input also writes to the linked images: changed texts need the right to update that image */
  writesImages?: true;
}

export interface RelationRule {
  schema: z.ZodType;
  on: ReadonlyArray<RelationAction>;
  link?: LinkRule;
}

export interface ModelAllowlist {
  relations: Record<string, RelationRule>;
  /** the columns that hold the id of a linked row: a client links through the relation only, so they are not accepted as columns */
  foreignKeys?: readonly string[];
}

const both: ReadonlyArray<RelationAction> = ["create", "update"];
const onCreate: ReadonlyArray<RelationAction> = ["create"];

const readTerms: LinkRule = {
  target: "Term",
  subject: "Term",
  action: "read",
};

const heroImage = (): RelationRule => ({
  schema: relation.heroImage(),
  on: both,
  link: {
    target: "Image",
    subject: "Image",
    action: "update",
    column: "heroImageId",
    writesImages: true,
  },
});

const gallery = (): RelationRule => ({
  schema: relation.images(),
  on: both,
  link: {
    target: "Image",
    subject: "Image",
    action: "update",
    writesImages: true,
  },
});

const terms = (): RelationRule => ({
  schema: relation.toMany(),
  on: both,
  link: readTerms,
});

/** what an upload connects the new image or file to */
const uploadLink = (
  target: Prisma.ModelName,
  subject: AppSubjectName = target as AppSubjectName
): RelationRule => ({
  schema: relation.connectOnly(),
  on: onCreate,
  link: { target, subject, action: "update" },
});

const stopUploadLink = (): RelationRule => ({
  schema: relation.connectOnly(),
  on: onCreate,
  link: {
    target: "TourStop",
    subject: "Tour",
    action: "update",
    parent: { column: "tourId", target: "Tour", subject: "Tour" },
  },
});

/** one entry per Prisma model; a model without relations to write has none */
export const allowlist: Record<Prisma.ModelName, ModelAllowlist> = {
  User: { relations: {} },
  Token: { relations: {} },
  Setting: { relations: {} },
  Module: { relations: {} },
  Term: {
    relations: {
      taxonomy: {
        schema: relation.toOne(),
        on: onCreate,
        link: {
          target: "Taxonomy",
          subject: "Taxonomy",
          action: "read",
          column: "taxonomyId",
        },
      },
    },
    foreignKeys: ["taxonomyId"],
  },
  Taxonomy: {
    relations: {
      modules: {
        schema: relation.toMany(),
        on: both,
        link: { target: "Module", subject: "Module", action: "read" },
      },
    },
  },
  DataImport: { relations: {} },
  DataExport: { relations: {} },
  EventDate: { relations: {} },
  Event: {
    relations: {
      terms: terms(),
      primaryTerms: terms(),
      locations: {
        schema: relation.toMany(),
        on: both,
        link: { target: "Location", subject: "Location", action: "read" },
      },
      dates: { schema: relation.eventDates(), on: both },
      heroImage: heroImage(),
    },
    foreignKeys: ["heroImageId"],
  },
  Location: {
    relations: {
      terms: terms(),
      primaryTerms: terms(),
      heroImage: heroImage(),
      images: gallery(),
    },
    foreignKeys: ["heroImageId"],
  },
  Tour: {
    relations: { heroImage: heroImage() },
    foreignKeys: ["heroImageId"],
  },
  TourStop: {
    relations: {
      heroImage: heroImage(),
      images: gallery(),
      location: {
        schema: relation.toOne(),
        on: both,
        link: {
          target: "Location",
          subject: "Location",
          action: "read",
          column: "loactionId",
        },
      },
    },
    foreignKeys: ["heroImageId", "loactionId"],
  },
  Page: {
    relations: { heroImage: heroImage() },
    foreignKeys: ["heroImageId"],
  },
  Image: {
    relations: {
      heroImageEvents: uploadLink("Event"),
      heroImageLocations: uploadLink("Location"),
      heroImageTours: uploadLink("Tour"),
      heroImageTourStops: stopUploadLink(),
      heroImagePages: uploadLink("Page"),
      tourStops: stopUploadLink(),
      locations: uploadLink("Location"),
      profileImageUsers: uploadLink("User"),
    },
  },
  File: {
    relations: { dataImports: uploadLink("DataImport") },
  },
};

/** the relation inputs a public suggestion may send: existing terms by id, and its own image's texts */
const suggestedTerms = z.strictObject({ connect: refs }).partial();

const suggestedHeroImage = z.strictObject({
  connect: ref,
  update: imageMetaUpdate.optional(),
});

export const suggestionInput = {
  Event: z
    .strictObject({
      terms: suggestedTerms,
      dates: z.strictObject({ create: z.array(newDate) }).partial(),
      heroImage: suggestedHeroImage,
    })
    .partial(),
  Location: z
    .strictObject({
      terms: suggestedTerms,
      heroImage: suggestedHeroImage,
    })
    .partial(),
};

export const invalidInput = (field: string) =>
  new ApiError(httpStatus.UNPROCESSABLE_ENTITY, `Invalid ${field} input`);

/** passes when the value has the shape, else the request is refused as a whole; the details stay in the debug log */
export const parseOrReject = (
  schema: z.ZodType,
  value: unknown,
  field: string
): void => {
  const result = schema.safeParse(value);
  if (result.success) return;

  logger.debug(`input refused for ${field}: ${result.error.message}`);
  throw invalidInput(field);
};

/**
 * The relation inputs of a public suggestion, checked before anything is
 * written. A `null` value is skipped here: it carries no relation input (the
 * services connect an image only when an id is given).
 */
export const parseSuggestionInput = (
  kind: keyof typeof suggestionInput,
  data: Record<string, unknown>
): void => {
  const { shape } = suggestionInput[kind];

  (Object.keys(shape) as Array<keyof typeof shape>).forEach((key) => {
    const value = data[key];
    if (value === undefined || value === null) return;

    parseOrReject(shape[key] as z.ZodType, value, key);
  });
};
