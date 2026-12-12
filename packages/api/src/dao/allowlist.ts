import httpStatus from "http-status";
import { Prisma } from "../generated/prisma/client.js";
import { z } from "zod";
import { GraphQLEmailAddress } from "graphql-scalars";
import type { AppSubjectName } from "@culturemap/core";

import { ApiError } from "../utils/ApiError.js";
import { logger } from "../services/serviceLogging.js";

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

const dateFields = {
  date: dateValue,
  begin: dateValue,
  end: dateValue,
};

/** the answer for a date that ends before it begins: the caller sees this text */
export const DATE_ORDER_MESSAGE =
  "The end of a date must not lie before its begin";

/** a date whose end lies before its begin; a value that is no date is left to the other checks */
const endBeforeBegin = (d: { begin?: unknown; end?: unknown }) => {
  if (d.begin === undefined || d.end === undefined) return false;

  const begin = new Date(d.begin as string | Date).getTime();
  const end = new Date(d.end as string | Date).getTime();

  return end < begin;
};

const orderedDate = {
  error: DATE_ORDER_MESSAGE,
  params: { answer: true },
};

const newDate = z
  .strictObject(dateFields)
  .refine((d) => !endBeforeBegin(d), orderedDate);

/** the changed columns of a stored date */
const dateChange = z
  .strictObject(dateFields)
  .partial()
  .refine((d) => !endBeforeBegin(d), orderedDate);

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
        update: z.array(z.strictObject({ where: ref, data: dateChange })),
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
  /** a list that holds at most this many rows after a write (a gallery) */
  max?: number;
  /** an upload link: the relation of the target record that the new image joins, which is where its `max` is read */
  into?: string;
}

export interface ModelAllowlist {
  relations: Record<string, RelationRule>;
  /**
   * What a client may put into `where` and `orderBy` of a list or a single
   * read, per caller class. A model that no client filters (only the server
   * builds its `where`) has none.
   */
  filters?: ModelFilters;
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

/** the most images a location or event gallery holds */
export const GALLERY_MAX_IMAGES = 10;

/** the answer when a write would leave more images than a gallery holds */
export const GALLERY_LIMIT_MESSAGE = `A gallery holds at most ${GALLERY_MAX_IMAGES} images.`;

/** a gallery; `max` is its upper bound, a gallery without one is unlimited */
const gallery = (max?: number): RelationRule => ({
  schema: relation.images(),
  on: both,
  link: {
    target: "Image",
    subject: "Image",
    action: "update",
    writesImages: true,
  },
  ...(max === undefined ? {} : { max }),
});

const terms = (): RelationRule => ({
  schema: relation.toMany(),
  on: both,
  link: readTerms,
});

/** what an upload connects the new image or file to */
const uploadLink = (
  target: Prisma.ModelName,
  subject: AppSubjectName = target as AppSubjectName,
  into?: string
): RelationRule => ({
  schema: relation.connectOnly(),
  on: onCreate,
  link: { target, subject, action: "update" },
  ...(into === undefined ? {} : { into }),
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

  // a rule whose text the caller is meant to read
  const answer = result.error.issues.find(
    (issue) =>
      issue.code === "custom" &&
      (issue as { params?: { answer?: boolean } }).params?.answer
  );
  if (answer)
    throw new ApiError(httpStatus.UNPROCESSABLE_ENTITY, answer.message);

  throw invalidInput(field);
};

/* ------------------------------------------------------------------------ */
/* where and orderBy of the reads                                            */
/* ------------------------------------------------------------------------ */

type Kind = "int" | "float" | "string" | "boolean" | "date";

/** the columns a client may filter on, by name and kind */
type Columns = Record<string, Kind>;

/**
 * One filterable row type. `columns` are the columns a client may filter and
 * sort by, `sortOnly` columns it may only sort by. A relation reaches a row
 * type that has no relations of its own, so a filter never walks further than
 * one step from the model it is sent to (and never to an owner's e-mail or
 * password, tokens or other private columns, which no spec lists).
 */
export interface FilterSpec {
  columns: Columns;
  sortOnly?: Columns;
  relations?: Record<string, { to: FilterSpec; many: boolean }>;
}

/** who asks: a visitor who reads published records only, or a signed-in caller of the editorial side */
export type CallerClass = "public" | "editorial";

export interface ModelFilters {
  where: Record<CallerClass, z.ZodType>;
  orderBy: Record<CallerClass, z.ZodType>;
}

const MAX_FILTER_DEPTH = 16;

/** the nesting of arrays and objects; a filter that is nested deeper than any form builds is refused before Zod looks at it */
const depthOf = (value: unknown, depth = 0): number => {
  if (depth > MAX_FILTER_DEPTH || !value || typeof value !== "object")
    return depth;

  return (Array.isArray(value) ? value : Object.values(value)).reduce(
    (deepest: number, v) => Math.max(deepest, depthOf(v, depth + 1)),
    depth
  );
};

const scalarOf = (kind: Kind): z.ZodType => {
  switch (kind) {
    case "int":
      return z.int();
    case "float":
      return z.number();
    case "string":
      return z.string();
    case "boolean":
      return z.boolean();
    default:
      // dates come as text from a client and as Date from the server
      return z.union([z.string(), z.date()]);
  }
};

/** Prisma takes one value or a list for the list operators */
const oneOrMany = (value: z.ZodType) => z.union([value, z.array(value)]);

const operatorsOf = (kind: Kind) => {
  const value = scalarOf(kind);

  const base = {
    equals: value.nullable(),
    in: oneOrMany(value),
    notIn: oneOrMany(value),
  };

  if (kind === "boolean") return base;

  const compared = {
    ...base,
    lt: value,
    lte: value,
    gt: value,
    gte: value,
  };

  return kind === "string"
    ? {
        ...compared,
        contains: value,
        startsWith: value,
        endsWith: value,
        mode: z.enum(["default", "insensitive"]),
      }
    : compared;
};

/** a plain value, null, or an object of the operators of the kind (`not` takes one more level) */
const filterOf = (kind: Kind): z.ZodType => {
  const operators = operatorsOf(kind);
  const inner = z.strictObject(operators).partial();

  return z.union([
    scalarOf(kind),
    z.null(),
    z
      .strictObject({
        ...operators,
        not: z.union([scalarOf(kind), z.null(), inner]),
      })
      .partial(),
  ]);
};

const whereCache = new Map<FilterSpec, z.ZodType>();

/** the `where` of one row type: its columns, its relations and AND, OR and NOT over them */
const whereOf = (spec: FilterSpec): z.ZodType => {
  const cached = whereCache.get(spec);
  if (cached) return cached;

  const schema: z.ZodType = z.lazy(() => {
    const each = oneOrMany(schema);

    return z
      .strictObject({
        AND: each,
        OR: each,
        NOT: each,
        ...Object.fromEntries(
          Object.entries(spec.columns).map(([name, kind]) => [
            name,
            filterOf(kind),
          ])
        ),
        ...Object.fromEntries(
          Object.entries(spec.relations ?? {}).map(([name, relationSpec]) => {
            const target = whereOf(relationSpec.to);

            return [
              name,
              relationSpec.many
                ? z
                    .strictObject({ some: target, every: target, none: target })
                    .partial()
                : z.union([
                    target,
                    z.strictObject({ is: target, isNot: target }).partial(),
                  ]),
            ];
          })
        ),
      })
      .partial();
  });

  whereCache.set(spec, schema);
  return schema;
};

const direction = z.enum(["asc", "desc"]);

/** one or a list of `{ column: "asc" | "desc" }`, each with exactly one column */
const orderByOf = (spec: FilterSpec): z.ZodType => {
  const entry = z
    .strictObject(
      Object.fromEntries(
        Object.keys({ ...spec.columns, ...spec.sortOnly })
          .filter((name) => name !== "fullText")
          .map((name) => [name, direction])
      )
    )
    .partial()
    .refine((one) => Object.keys(one).length === 1);

  return oneOrMany(entry);
};

const filtersOf = (
  forPublic: FilterSpec,
  forEditorial: FilterSpec = forPublic
): ModelFilters => ({
  where: { public: whereOf(forPublic), editorial: whereOf(forEditorial) },
  orderBy: { public: orderByOf(forPublic), editorial: orderByOf(forEditorial) },
});

/** the columns that exist once per language */
const perLanguage = (...names: string[]): Columns =>
  Object.fromEntries(
    names.flatMap((name) => [
      [`${name}_de`, "string"],
      [`${name}_en`, "string"],
    ])
  );

const stamps: Columns = { createdAt: "date", updatedAt: "date" };

/** a related row that is only named by its id */
const byId: FilterSpec = { columns: { id: "int" } };

const termRow: FilterSpec = {
  columns: {
    id: "int",
    taxonomyId: "int",
    ...perLanguage("name", "slug"),
    hasReducedVisibility: "boolean",
    iconKey: "string",
    berlinDeKey: "string",
    color: "string",
    colorDark: "string",
    fullText: "string",
    ...stamps,
  },
};

const taxonomyColumns: Columns = {
  id: "int",
  ...perLanguage("name", "slug"),
  hasIcons: "boolean",
  hasReducedVisibility: "boolean",
  hasColor: "boolean",
  isRequired: "boolean",
  collectPrimaryTerm: "boolean",
  multiTerm: "boolean",
  fullText: "string",
  ...stamps,
};

const moduleRow: FilterSpec = {
  columns: { id: "int", key: "string", withTaxonomies: "boolean" },
};

const eventDateRow: FilterSpec = {
  columns: { id: "int", date: "date", begin: "date", end: "date" },
};

/** the owner of a row is named by its id and nothing else: no e-mail, no password, no tokens */
const ownerRelation = { to: byId, many: false };

const manyRows = (to: FilterSpec) => ({ to, many: true });
const oneRow = (to: FilterSpec) => ({ to, many: false });

const eventColumns: Columns = {
  id: "int",
  ...perLanguage("title", "slug", "description", "metaDesc"),
  address: "string",
  organiser: "string",
  isFree: "boolean",
  ticketFee: "string",
  status: "int",
  firstEventDate: "date",
  lastEventDate: "date",
  fullText: "string",
  ...stamps,
};

const eventPublic: FilterSpec = {
  columns: eventColumns,
  relations: {
    terms: manyRows(termRow),
    primaryTerms: manyRows(termRow),
    dates: manyRows(eventDateRow),
  },
};

const eventEditorial: FilterSpec = {
  columns: { ...eventColumns, isImported: "boolean", ownerId: "int" },
  relations: {
    ...eventPublic.relations,
    owner: ownerRelation,
    locations: manyRows(byId),
  },
};

const locationColumns: Columns = {
  id: "int",
  ...perLanguage(
    "title",
    "slug",
    "description",
    "offers",
    "accessibilityInformation",
    "metaDesc"
  ),
  status: "int",
  lat: "float",
  lng: "float",
  agency: "string",
  fullText: "string",
  ...stamps,
};

const locationPublic: FilterSpec = {
  columns: locationColumns,
  relations: {
    terms: manyRows(termRow),
    primaryTerms: manyRows(termRow),
  },
};

const locationEditorial: FilterSpec = {
  columns: { ...locationColumns, ownerId: "int" },
  relations: { ...locationPublic.relations, owner: ownerRelation },
};

const tourColumns: Columns = {
  id: "int",
  ...perLanguage(
    "title",
    "slug",
    "duration",
    "distance",
    "teaser",
    "description",
    "metaDesc"
  ),
  orderNumber: "int",
  status: "int",
  fullText: "string",
  ...stamps,
};

const tourPublic: FilterSpec = { columns: tourColumns };

const tourEditorial: FilterSpec = {
  columns: { ...tourColumns, ownerId: "int" },
  relations: { owner: ownerRelation },
};

const pageColumns: Columns = {
  id: "int",
  ...perLanguage("title", "slug", "intro", "content", "metaDesc"),
  status: "int",
  fullText: "string",
  ...stamps,
};

const pagePublic: FilterSpec = { columns: pageColumns };

const pageEditorial: FilterSpec = {
  columns: { ...pageColumns, ownerId: "int" },
  relations: { owner: ownerRelation },
};

/** everybody reads images, so the owner is named by its id for everybody */
const imageSpec: FilterSpec = {
  columns: {
    id: "int",
    nanoid: "string",
    ...perLanguage("alt", "credits"),
    cropPosition: "int",
    status: "int",
    orderNumber: "int",
    type: "string",
    ownerId: "int",
    ...stamps,
  },
  relations: { owner: ownerRelation },
};

const taxonomySpec: FilterSpec = {
  columns: taxonomyColumns,
  relations: { terms: manyRows(termRow), modules: manyRows(moduleRow) },
};

const termSpec: FilterSpec = {
  columns: termRow.columns,
  relations: { taxonomy: oneRow({ columns: taxonomyColumns }) },
};

/** only users who may manage users read this list: the password, the token version and the tokens are never offered */
const userSpec: FilterSpec = {
  columns: {
    id: "int",
    email: "string",
    firstName: "string",
    lastName: "string",
    role: "string",
    emailVerified: "boolean",
    acceptedTerms: "boolean",
    userBanned: "boolean",
    ownsEventImports: "boolean",
    ownsContentOnDelete: "boolean",
    ownsSubmittedSuggestions: "boolean",
    fullText: "string",
    ...stamps,
  },
};

const importExportColumns: Columns = {
  id: "int",
  title: "string",
  lang: "string",
  type: "string",
  status: "int",
  ownerId: "int",
  ...stamps,
};

/** the lists of the import and export screens sort by the counts of their logs, too */
const dataImportSpec: FilterSpec = {
  columns: importExportColumns,
  sortOnly: { log: "string", errors: "string", warnings: "string" },
  relations: { owner: ownerRelation },
};

const dataExportSpec: FilterSpec = {
  columns: importExportColumns,
  sortOnly: { log: "string", errors: "string" },
  relations: { owner: ownerRelation },
};

/**
 * Checks the `where` and `orderBy` a client sent to a list or a single read:
 * a key, an operator or a relation that is not listed for the caller refuses
 * the whole request.
 */
export const parseFilters = (
  filters: ModelFilters,
  callerClass: CallerClass,
  input: { where?: unknown; orderBy?: unknown }
): void => {
  const { where, orderBy } = input;

  if (where !== undefined && where !== null) {
    if (depthOf(where) > MAX_FILTER_DEPTH) throw invalidInput("where");
    parseOrReject(filters.where[callerClass], where, "where");
  }

  if (orderBy !== undefined && orderBy !== null) {
    if (depthOf(orderBy) > MAX_FILTER_DEPTH) throw invalidInput("orderBy");
    parseOrReject(filters.orderBy[callerClass], orderBy, "orderBy");
  }
};

/**
 * The page arguments of a list. `pageIndex` and `pageSize` may not be
 * negative; the size is clamped to the configured maximum where the rows are
 * read (`pageOf`).
 */
export const pageArgs = z.strictObject({
  pageIndex: z.int().min(0),
  pageSize: z.int().min(0),
});

/** a password has at least ten characters, as the forms of the admin app ask for */
export const PASSWORD_MIN_LENGTH = 10;

export const passwordRule = z.string().min(PASSWORD_MIN_LENGTH);

/** the roles an account can have; the other role names belong to tokens */
export const userRoleRule = z.enum([
  "administrator",
  "editor",
  "contributor",
  "user",
]);

/** an address as the e-mail type of the schema takes it */
export const emailRule = z.string().refine((value) => {
  try {
    GraphQLEmailAddress.parseValue(value);
    return true;
  } catch {
    return false;
  }
});

/** the sites a mail can link to */
export const mailScopeRule = z.enum(["frontend", "backend", "api"]);

/** one entry per Prisma model; a model without relations to write has none */
export const allowlist: Record<Prisma.ModelName, ModelAllowlist> = {
  User: {
    relations: {},
    filters: filtersOf({ columns: {} }, userSpec),
  },
  Token: { relations: {} },
  ShareLink: { relations: {} },
  ShareSession: { relations: {} },
  Setting: { relations: {} },
  Module: { relations: {} },
  Term: {
    filters: filtersOf(termSpec),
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
    filters: filtersOf(taxonomySpec),
    relations: {
      modules: {
        schema: relation.toMany(),
        on: both,
        link: { target: "Module", subject: "Module", action: "read" },
      },
    },
  },
  DataImport: { relations: {}, filters: filtersOf(dataImportSpec) },
  DataExport: { relations: {}, filters: filtersOf(dataExportSpec) },
  EventDate: { relations: {} },
  Event: {
    filters: filtersOf(eventPublic, eventEditorial),
    relations: {
      terms: terms(),
      primaryTerms: terms(),
      placeTerms: terms(),
      locations: {
        schema: relation.toMany(),
        on: both,
        link: { target: "Location", subject: "Location", action: "read" },
      },
      dates: { schema: relation.eventDates(), on: both },
      heroImage: heroImage(),
      images: gallery(GALLERY_MAX_IMAGES),
    },
    foreignKeys: ["heroImageId"],
  },
  Location: {
    filters: filtersOf(locationPublic, locationEditorial),
    relations: {
      terms: terms(),
      primaryTerms: terms(),
      heroImage: heroImage(),
      images: gallery(GALLERY_MAX_IMAGES),
    },
    foreignKeys: ["heroImageId"],
  },
  Tour: {
    filters: filtersOf(tourPublic, tourEditorial),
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
          column: "locationId",
        },
      },
    },
    foreignKeys: ["heroImageId", "locationId"],
  },
  Page: {
    filters: filtersOf(pagePublic, pageEditorial),
    relations: { heroImage: heroImage() },
    foreignKeys: ["heroImageId"],
  },
  Image: {
    filters: filtersOf(imageSpec),
    relations: {
      heroImageEvents: uploadLink("Event"),
      heroImageLocations: uploadLink("Location"),
      heroImageTours: uploadLink("Tour"),
      heroImageTourStops: stopUploadLink(),
      heroImagePages: uploadLink("Page"),
      tourStops: stopUploadLink(),
      locations: uploadLink("Location", "Location", "images"),
      events: uploadLink("Event", "Event", "images"),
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
  connect: z.strictObject({ id, claimKey: z.string().min(1).max(64) }),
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
