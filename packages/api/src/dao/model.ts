import httpStatus from "http-status";
import lodash from "lodash";
import { Prisma } from "../generated/prisma/client.js";
import {
  ImageStatus,
  PublishStatus,
  caslSubject,
  filteredOutputByBlacklist,
} from "@culturemap/core";
import type { AppAbility, AppSubjectName } from "@culturemap/core";

import {
  ApiError,
  filteredOutputByBlacklistOrNotFound,
} from "../utils/index.js";
import { authorizationRejected } from "../errors/index.js";
import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient, ApiTransactionClient } from "../db/client.js";
import type { CulturemapScopes } from "../config/index.js";
import {
  allowlist,
  invalidInput,
  pageArgs,
  parseFilters,
  parseOrReject,
} from "./allowlist.js";
import type { RelationAction } from "./allowlist.js";
import {
  assertNewGalleriesWithinLimit,
  daoGalleryAssertWithinLimit,
  limitedRelations,
  limitedTargetsOf,
} from "./galleryLimit.js";
import { assertCanLink } from "./link.js";
import { stableOrderBy } from "./order.js";
import { mapJsonToTranslatedColumns } from "../translations/index.js";
import {
  SLUG_SAME_IN_RECORD_HINT,
  daoSharedCheckSlugUnique,
  daoSharedGenerateFullText,
} from "./shared.js";
import type { Where } from "./ability.js";
import {
  abilityWhere,
  andWhere,
  assertCan,
  isRecordNotFound,
  isSystemAbility,
  isUnrestricted,
  readShape,
  refusedOrMissing,
} from "./ability.js";

/** A row as the data layer sees it: the columns by name. */
export type Row = Record<string, unknown>;

/**
 * What the data layer needs of a Prisma model delegate. The delegates of the
 * generated client have generic argument types that no plain interface
 * matches, so a declaration hands its delegate over with
 * `as unknown as ModelDelegate`.
 */
export interface ModelDelegate<R extends Row = Row> {
  findMany(args?: object): Promise<R[]>;
  findFirst(args?: object): Promise<R | null>;
  findUnique(args: object): Promise<R | null>;
  create(args: object): Promise<R>;
  update(args: object): Promise<R>;
  upsert(args: object): Promise<R>;
  delete(args: object): Promise<R>;
  updateMany(args: object): Promise<{ count: number }>;
  deleteMany(args?: object): Promise<{ count: number }>;
  count(args?: object): Promise<number>;
}

export type IncludeView = "public" | "editorial";

export interface ModelDeclaration<R extends Row = Row> {
  /** the subject of the rules */
  model: AppSubjectName;
  /** the Prisma model: its entry in the allowlist says which relations a write may carry */
  prismaModel: Prisma.ModelName;
  /** read at call time, so tests and scripts get the client in use; inside a transaction the transaction client is passed */
  delegate: (client?: ApiDbClient) => ModelDelegate<R>;
  /** the columns of the model: only these take part in the before/after check */
  scalarFields: readonly string[];
  privateKeysScope: CulturemapScopes;
  translatedColumns?: string[];
  fullTextKeys?: string[];
  /** the slug check is a data rule, not a visibility rule: it always sees every row */
  slug?: { uniqueInObject: boolean };
  /** nullable columns a list sorts with empty values last, in both directions */
  nullsLast?: readonly string[];
  /** nullable Json columns: a `null` input is stored as SQL NULL */
  jsonColumns?: string[];
  owner?: { relation: "owner"; column: "ownerId" };
  /**
   * Rows whose rules are those of a parent row (a tour stop follows its tour):
   * `model` is then the parent's subject, reads are filtered by the parent's
   * read rule through `relation`, and writes are checked against the parent
   * row with the same action.
   */
  policyParent?: {
    relation: string;
    column: string;
    /** a new row gets the owner of its parent row */
    inheritOwner?: true;
    /** the parent row, or null when there is none */
    load: (id: number) => Promise<Row | null>;
  };
  /** columns a caller may send on an update only with the value stored: it never changes them (e.g. the type of an import) */
  unchangeable?: string[];
  /** columns only the server writes (e.g. the file paths in an image's `meta`): a caller other than the system may send them only with the value stored, and not at all on a create */
  serverWritten?: string[];
  /** the row a create starts from, e.g. `{ isImported: false }` */
  createDefaults?: Partial<R>;
  /** an owner's save of a published record sends it back to review */
  reviewOnSave?: true;
  /** narrows the list and its count beyond the rules (a `where` ANDed to every client filter); `undefined` leaves them as they are */
  listRestriction?: (ability: AppAbility) => Where | undefined;
  /** drops the client keys that the rules decide */
  readOverrides?: (clientWhere: Where, ability: AppAbility) => Where;
  /** per use (list, single, ...): the include of the requested fields */
  includes?: Record<
    string,
    (
      fields: Set<string>,
      view: IncludeView,
      ability: AppAbility
    ) => object | undefined
  >;
  /**
   * follow-up work after a create or update; a returned row replaces the written
   * one in the answer. `client` is the transaction's client when the caller
   * passed one to `create`.
   */
  afterWrite?: (
    row: R,
    action: "create" | "update",
    client?: ApiDbClient
  ) => Promise<R | undefined>;
  /**
   * An update of a row of this model locks the row and runs in one transaction
   * with `afterUpdateInTransaction`, so what that step derives from the stored
   * rows is derived from the rows the update left.
   */
  lockOnUpdate?: true;
  /** runs in the transaction of an update, after the row is written; the transaction's client is passed */
  afterUpdateInTransaction?: (
    row: R,
    tx: ApiTransactionClient
  ) => Promise<void>;
  /** a delete marks the record's hero image, and with `gallery` its gallery images too, as DELETED in the same transaction, so housekeeping removes their files */
  contentImages?: { gallery: boolean };
  /** runs in the same transaction as the delete: a refused delete leaves its work undone */
  beforeDelete?: (id: number, tx: ApiTransactionClient) => Promise<void>;
  /** runs after the row is gone, e.g. to remove its files; the deleted row is passed */
  afterDelete?: (row: R) => Promise<void>;
  /** the answer when the database refuses the delete because another row still points here (a row added after `beforeDelete` looked) */
  inUseMessage?: string;
}

/** what a caller may add to an update */
export interface UpdateOptions {
  /**
   * Runs in the transaction of the update, after the row is locked and before
   * it is written (models with `lockOnUpdate` only): it throws to refuse the
   * update when what the caller based its input on is no longer stored.
   */
  check?: (tx: ApiTransactionClient) => Promise<void>;
}

type ContentModelKey = "event" | "location" | "tour" | "page" | "tourStop";

/** the name of a Prisma model on the client: `TourStop` is `tourStop` */
const modelKey = (model: string) =>
  (model.charAt(0).toLowerCase() + model.slice(1)) as ContentModelKey;

/** The records that are deleted together: per kind their ids, and whether their gallery images go too. */
export type ContentImageTargets = Partial<
  Record<ContentModelKey, { ids: number[]; gallery: boolean }>
>;

/**
 * Marks the hero images, and where asked the gallery images, of the records that are about to
 * be deleted as DELETED. The housekeeping deletes the rows marked so with their files. An image
 * that any other record still uses (as hero image, in a gallery, or as a profile image) is left
 * alone. Called with the client of the transaction that deletes the records, before they go.
 */
export const markContentImagesDeleted = async (
  tx: ApiDbClient,
  targets: ContentImageTargets
): Promise<number> => {
  const imageIds = new Set<number>();
  for (const [model, target] of Object.entries(targets)) {
    if (!target || target.ids.length === 0) continue;

    const rows = (await (tx as unknown as Record<string, ModelDelegate>)[
      model
    ].findMany({
      where: { id: { in: target.ids } },
      select: {
        heroImageId: true,
        ...(target.gallery ? { images: { select: { id: true } } } : {}),
      },
    })) as { heroImageId: number | null; images?: { id: number }[] }[];
    for (const row of rows) {
      if (row.heroImageId !== null) imageIds.add(row.heroImageId);
      for (const image of row.images ?? []) imageIds.add(image.id);
    }
  }
  if (imageIds.size === 0) return 0;

  // a record outside the deleted ones that points at the image keeps it
  const unused = (model: ContentModelKey) => ({
    none: { id: { notIn: targets[model]?.ids ?? [] } },
  });

  const result = await tx.image.updateMany({
    where: {
      id: { in: [...imageIds] },
      heroImageEvents: unused("event"),
      events: unused("event"),
      heroImageLocations: unused("location"),
      locations: unused("location"),
      heroImageTours: unused("tour"),
      heroImagePages: unused("page"),
      heroImageTourStops: unused("tourStop"),
      tourStops: unused("tourStop"),
      profileImageUsers: { none: {} },
    },
    data: { status: ImageStatus.DELETED },
  });

  return result.count;
};

/**
 * Nullable Json columns take `Prisma.DbNull` for SQL NULL; a plain `null` is a
 * validation error. Returns a copy; objects and `undefined` stay as they are,
 * only the declared top-level columns are looked at.
 */
export const jsonNullToDbNull = <T extends Row>(
  data: T,
  jsonColumns: readonly string[] = []
): T => {
  const out: Row = { ...data };

  jsonColumns.forEach((column) => {
    if (Object.hasOwn(out, column) && out[column] === null)
      out[column] = Prisma.DbNull;
  });

  return out as T;
};

const invalidOwner = () =>
  new ApiError(httpStatus.UNPROCESSABLE_ENTITY, "Invalid owner input");

/**
 * The owner of a write is `{ connect: { id } }` and nothing else: no nested
 * create or update of a user, no further keys.
 */
const ownerIdOf = (owner: unknown): number => {
  const isPlain = (value: unknown): value is Row =>
    !!value && typeof value === "object" && !Array.isArray(value);

  if (!isPlain(owner)) throw invalidOwner();

  const keys = Object.keys(owner);
  if (keys.length !== 1 || keys[0] !== "connect") throw invalidOwner();

  const connect = owner.connect;
  if (!isPlain(connect)) throw invalidOwner();

  const connectKeys = Object.keys(connect);
  if (connectKeys.length !== 1 || connectKeys[0] !== "id") throw invalidOwner();

  if (!Number.isInteger(connect.id)) throw invalidOwner();

  return connect.id as number;
};

/** how often an update is tried again when another update changed the search text meanwhile */
const UPDATE_TRIES = 5;
const STALE = Symbol("stale");

const notFound = () => new ApiError(httpStatus.NOT_FOUND, "Not found");

/**
 * The generic data layer of one model: every read and write takes the
 * caller's ability, builds its `where` from the rules and checks writes
 * against the rules. Only `dao/` touches Prisma.
 */
export const defineModelDao = <R extends Row = Row>(d: ModelDeclaration<R>) => {
  // a limit is counted under the row lock of the record, so a model with a
  // limited relation must lock on update
  if (limitedRelations(d.prismaModel).length > 0 && !d.lockOnUpdate)
    throw new Error(
      `${d.prismaModel} has a limited relation and needs lockOnUpdate`
    );

  const privateKeys = () =>
    getApiConfig().db.privateJSONDataKeys[d.privateKeysScope];

  const output = <T extends object | object[] | null | undefined>(rows: T) =>
    filteredOutputByBlacklist(rows, privateKeys());
  const outputOrNotFound = <T extends object | object[] | null | undefined>(
    row: T
  ) => filteredOutputByBlacklistOrNotFound(row, privateKeys());

  /** the rules as a `where` of this model, through the parent relation when the parent decides */
  const policyWhere = (
    ability: AppAbility,
    action: "read" | "update" | "delete"
  ) => {
    const policy = abilityWhere(ability, action, d.model);

    if (policy === null || !d.policyParent || isUnrestricted(policy))
      return policy;

    return { [d.policyParent.relation]: policy };
  };

  const readWhere = (ability: AppAbility, clientWhere?: Where | null) => {
    const policy = policyWhere(ability, "read");
    if (policy === null) return null;

    const client = clientWhere ?? {};

    return andWhere(
      d.readOverrides ? d.readOverrides(client, ability) : client,
      policy
    );
  };

  /** the `where` of a list: the read rules and the client filter, narrowed by the model's list restriction */
  const listWhere = (ability: AppAbility, clientWhere?: Where | null) => {
    const where = readWhere(ability, clientWhere);
    const restriction = d.listRestriction?.(ability);

    return where === null || !restriction
      ? where
      : andWhere(where, restriction);
  };

  const writeWhere = (
    ability: AppAbility,
    action: "update" | "delete",
    id: number
  ) => {
    const policy = policyWhere(ability, action);
    return policy && !isUnrestricted(policy) ? { id, AND: [policy] } : { id };
  };

  const scalarsOf = (data: Row): Row => {
    const out: Row = {};

    Object.keys(data).forEach((key) => {
      // null and undefined mean "not changed" for the check; Prisma still sees them
      if (data[key] === undefined || data[key] === null) return;
      if (d.scalarFields.includes(key)) out[key] = data[key];
    });

    return out;
  };

  const mappedScalarsOf = (data: Row): Row =>
    scalarsOf(
      d.translatedColumns
        ? mapJsonToTranslatedColumns({ ...data }, d.translatedColumns)
        : data
    );

  const checkSlug = async (data: Row, id?: number) => {
    if (!d.slug) return;

    const result = await daoSharedCheckSlugUnique(
      d.delegate().findMany,
      data.slug as Record<string, string>,
      d.slug.uniqueInObject,
      id
    );

    if (!result.ok)
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `Slug is not unique in [${Object.keys(result.errors).join(",")}]${
          result.sameInRecord ? SLUG_SAME_IN_RECORD_HINT : ""
        }`
      );
  };

  /**
   * The data of a write as Prisma takes it. `stored` is the row an update
   * starts from: the search text is built from the stored columns with the
   * sent ones laid over them, so a partial update keeps the words of the
   * columns it does not send.
   */
  const prepareData = (data: Row, stored?: Row): Row => {
    const mapped = d.translatedColumns
      ? mapJsonToTranslatedColumns({ ...data }, d.translatedColumns)
      : { ...data };

    const sent = Object.fromEntries(
      Object.entries(mapped).filter(([, value]) => value !== undefined)
    );

    const withFullText = d.fullTextKeys
      ? {
          ...mapped,
          fullText: daoSharedGenerateFullText(
            { ...stored, ...sent },
            d.fullTextKeys,
            d.translatedColumns
          ),
        }
      : mapped;

    return jsonNullToDbNull(withFullText, d.jsonColumns);
  };

  /**
   * The keys of a write: the columns of the model, the owner and the parent
   * (checked on their own), and the relations the allowlist lists for the
   * action, each in the shape the allowlist gives. Any other key, and every
   * other shape, refuses the whole write.
   */
  const guardInput = (data: Row, action: RelationAction) => {
    const { relations, foreignKeys = [] } = allowlist[d.prismaModel];

    Object.keys(data).forEach((key) => {
      if (data[key] === undefined) return;

      const rule = relations[key];
      if (rule?.on.includes(action)) {
        parseOrReject(rule.schema, data[key], key);
        return;
      }

      const own =
        key === d.owner?.relation ||
        key === d.policyParent?.relation ||
        d.translatedColumns?.includes(key) ||
        (d.scalarFields.includes(key) && !foreignKeys.includes(key));

      if (!own) throw invalidInput(key);
    });
  };

  /**
   * The `where` and `orderBy` a caller sent, checked against what the
   * caller's class may filter and sort by. The system (cron jobs, scripts)
   * builds its own and is not checked; so is a model that no client filters.
   */
  const guardFilters = (
    ability: AppAbility,
    input: { where?: unknown; orderBy?: unknown }
  ) => {
    const { filters } = allowlist[d.prismaModel];
    if (!filters || isSystemAbility(ability)) return;

    parseFilters(
      filters,
      readShape(ability, d.model).publishedOnly ? "public" : "editorial",
      input
    );
  };

  /** refuses the columns a caller may not set: `unchangeable` and `serverWritten` keep their stored value */
  const guardFixedColumns = (
    ability: AppAbility,
    input: Row,
    stored: Row | null
  ) => {
    const fixed = [
      ...(d.unchangeable ?? []),
      ...(isSystemAbility(ability) ? [] : (d.serverWritten ?? [])),
    ];

    fixed.forEach((column) => {
      if (input[column] === undefined) return;
      if (stored && lodash.isEqual(input[column], stored[column])) return;
      if (!stored && d.unchangeable?.includes(column)) return;

      throw invalidInput(column);
    });
  };

  const pageOf = (pageIndex?: number, pageSize?: number) => {
    const { defaultPageSize, maxPageSize } = getApiConfig().db;

    parseOrReject(pageArgs.shape.pageIndex, pageIndex ?? 0, "pageIndex");
    parseOrReject(
      pageArgs.shape.pageSize,
      pageSize ?? defaultPageSize,
      "pageSize"
    );

    const size = Math.min(pageSize ?? defaultPageSize, maxPageSize);

    return { skip: (pageIndex ?? 0) * size, take: size };
  };

  /** runs the follow-up work of a write; its row, when it returns one, is the answer */
  const finish = async (
    row: Row | null | undefined,
    action: "create" | "update",
    client?: ApiDbClient
  ) => {
    if (!row || !d.afterWrite) return row;

    return (await d.afterWrite(row as R, action, client)) ?? row;
  };

  const loadBefore = async (id: number): Promise<Row> => {
    const before = await d.delegate().findUnique({ where: { id } });
    if (!before) throw notFound();
    return before;
  };

  /** the row the rules are checked against: the parent row for dependent rows */
  const policyRowOf = async (row: Row): Promise<Row> => {
    if (!d.policyParent) return row;

    const parent = await d.policyParent.load(
      row[d.policyParent.column] as number
    );
    if (!parent) throw notFound();

    return parent;
  };

  /** the id of a parent given as `{ connect: { id } }` and nothing else, or null */
  const parentIdOf = (value: unknown): number | null => {
    const isPlain = (v: unknown): v is Row =>
      !!v && typeof v === "object" && !Array.isArray(v);

    if (!isPlain(value)) return null;
    const keys = Object.keys(value);
    if (keys.length !== 1 || keys[0] !== "connect") return null;

    const connect = value.connect;
    if (!isPlain(connect)) return null;
    const connectKeys = Object.keys(connect);
    if (
      connectKeys.length !== 1 ||
      connectKeys[0] !== "id" ||
      !Number.isInteger(connect.id)
    )
      return null;

    return connect.id as number;
  };

  /** the parent row of a row that does not exist yet: `{ relation: { connect: { id } } }` */
  const policyRowOfNew = async (data: Row): Promise<Row> => {
    if (!d.policyParent) throw notFound();

    const relation = d.policyParent.relation;
    const parentId = parentIdOf(data[relation]);

    if (parentId === null)
      throw new ApiError(
        httpStatus.UNPROCESSABLE_ENTITY,
        `Invalid ${relation} input`
      );

    const parent = await d.policyParent.load(parentId);
    if (!parent) throw notFound();

    return parent;
  };

  return {
    /** the include of the fields a resolver asked for, for one use (list, single, ...) */
    includeFor(
      use: string,
      ability: AppAbility,
      fields: Set<string>
    ): object | undefined {
      const view: IncludeView = readShape(ability, d.model).publishedOnly
        ? "public"
        : "editorial";
      return d.includes?.[use]?.(fields, view, ability);
    },

    /**
     * Refuses a `where` or `orderBy` that the list query would refuse for this
     * caller; for filters that are stored now and run later.
     */
    checkFilters(
      ability: AppAbility,
      input: { where?: unknown; orderBy?: unknown }
    ): void {
      guardFilters(ability, input);
    },

    async query<T extends Row = R>(
      ability: AppAbility,
      a: {
        where?: Where | null;
        include?: object;
        select?: object;
        orderBy?: unknown;
        pageIndex?: number;
        pageSize?: number;
        /** every matching row, for the few-rows models and housekeeping; no page */
        unbounded?: true;
      } = {}
    ): Promise<T[]> {
      guardFilters(ability, a);

      const where = listWhere(ability, a.where);
      if (where === null) return [];

      const rows = await d.delegate().findMany({
        where,
        ...(a.select ? { select: a.select } : { include: a.include }),
        orderBy: stableOrderBy(a.orderBy, d.nullsLast),
        ...(a.unbounded ? {} : pageOf(a.pageIndex, a.pageSize)),
      });

      return output(rows) as unknown as T[];
    },

    async count(
      ability: AppAbility,
      clientWhere?: Where | null
    ): Promise<number> {
      guardFilters(ability, { where: clientWhere });

      const where = listWhere(ability, clientWhere);
      if (where === null) return 0;

      return d.delegate().count({ where });
    },

    async getFirst<T extends Row = R>(
      ability: AppAbility,
      clientWhere: Where | null | undefined,
      a: { include?: object; select?: object } = {}
    ): Promise<T> {
      guardFilters(ability, { where: clientWhere });

      const where = readWhere(ability, clientWhere);
      if (where === null) throw notFound();

      const row = await d.delegate().findFirst({
        where,
        ...(a.select ? { select: a.select } : { include: a.include }),
      });

      return outputOrNotFound(row) as T;
    },

    async getById<T extends Row = R>(
      ability: AppAbility,
      id: number,
      a: { include?: object; select?: object } = {}
    ): Promise<T> {
      const where = readWhere(ability, { id });
      if (where === null) throw notFound();

      const row = await d.delegate().findFirst({
        where,
        ...(a.select ? { select: a.select } : { include: a.include }),
      });

      return outputOrNotFound(row) as T;
    },

    /**
     * `server` holds values the calling service sets itself: they are merged
     * after the client's data and may set `serverWritten` columns. The caller's
     * rights are checked on the merged row; a `serverWritten` column inside
     * `clientData` is refused as before. `client` is the transaction's client
     * when the create is one step of a larger transaction.
     */
    async create(
      ability: AppAbility,
      clientData: Row,
      options: { server?: Row; client?: ApiDbClient } = {}
    ): Promise<R> {
      const data: Row = { ...clientData, ...options.server };
      const ownerId = d.owner ? ownerIdOf(data[d.owner.relation]) : undefined;

      guardInput(data, "create");
      guardFixedColumns(ability, clientData, null);

      let before = { ...d.createDefaults } as Row;
      let after: Row = {
        ...before,
        ...mappedScalarsOf(data),
        ...(ownerId !== undefined && d.owner
          ? { [d.owner.column]: ownerId }
          : {}),
      };

      let input: Row = data;

      if (d.policyParent) {
        // the parent decides, there is nothing of the new row to check
        before = await policyRowOfNew(data);
        after = before;

        if (d.policyParent.inheritOwner)
          input = { ...data, owner: { connect: { id: before.ownerId } } };
      }

      assertCan(ability, "create", d.model, before, after);

      await assertCanLink(
        ability,
        d.prismaModel,
        data,
        null,
        "create",
        options.client
      );

      assertNewGalleriesWithinLimit(d.prismaModel, data);

      await checkSlug(input);

      const created = await d
        .delegate(options.client)
        .create({ data: prepareData(input) });

      const row = await finish(created, "create", options.client);

      return outputOrNotFound(row) as R;
    },

    async update(
      ability: AppAbility,
      id: number,
      data: Row,
      options: UpdateOptions = {}
    ): Promise<R> {
      const ownerId = d.owner
        ? data[d.owner.relation] === undefined
          ? undefined
          : ownerIdOf(data[d.owner.relation])
        : undefined;

      guardInput(data, "update");

      /**
       * One try of the update. The search text is built from the row that was
       * read, so the write is made only if that text is still the stored one;
       * when another update got in between, the try is repeated from a fresh
       * read, and the two updates keep the words of both.
       */
      const attempt = async (): Promise<Row | typeof STALE> => {
        const input: Row = { ...data };
        const stored = await loadBefore(id);

        // a row stays with its parent: moving it would need the rules of the new parent too
        if (d.policyParent) {
          const { relation, column } = d.policyParent;
          const movedTo =
            input[relation] !== undefined
              ? parentIdOf(input[relation])
              : input[column];

          if (
            (input[relation] !== undefined || input[column] !== undefined) &&
            movedTo !== stored[column]
          )
            throw new ApiError(
              httpStatus.UNPROCESSABLE_ENTITY,
              `Invalid ${relation} input`
            );
        }

        const before = await policyRowOf(stored);

        // the row exists, so a refusal is "Access Denied"
        if (!ability.can("update", caslSubject(d.model, before)))
          throw authorizationRejected();

        const after: Row = d.policyParent
          ? before
          : {
              ...before,
              ...mappedScalarsOf(input),
              ...(ownerId !== undefined && d.owner
                ? { [d.owner.column]: ownerId }
                : {}),
            };

        if (
          d.reviewOnSave &&
          before.status === PublishStatus.PUBLISHED &&
          after.status === PublishStatus.PUBLISHED &&
          !ability.can("update", caslSubject(d.model, after), "status")
        ) {
          after.status = PublishStatus.FORREVIEW;
          input.status = PublishStatus.FORREVIEW;
        }

        guardFixedColumns(ability, input, stored);

        assertCan(ability, "update", d.model, before, after);

        await assertCanLink(ability, d.prismaModel, input, stored, "update");

        await checkSlug(input, id);

        const write = (client?: ApiDbClient) =>
          d.delegate(client).update({
            where: {
              ...writeWhere(ability, "update", id),
              ...(d.fullTextKeys ? { fullText: stored.fullText } : {}),
            },
            data: prepareData(input, stored),
          });

        try {
          if (!d.lockOnUpdate) return await write();

          return await getPrismaClient().$transaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM ${Prisma.raw(`"${d.prismaModel}"`)} WHERE "id" = ${id} FOR UPDATE`;
            await options.check?.(tx);

            const row = await write(tx);

            // counted after the write: the gallery as this save leaves it,
            // under the row lock that every upload into the gallery also takes
            await daoGalleryAssertWithinLimit(
              tx,
              limitedTargetsOf(d.prismaModel, input, id),
              httpStatus.UNPROCESSABLE_ENTITY
            );
            await d.afterUpdateInTransaction?.(row, tx);

            return row;
          });
        } catch (err) {
          if (!isRecordNotFound(err)) throw err;

          if (d.fullTextKeys) {
            const now = await d
              .delegate()
              .findUnique({ where: { id }, select: { fullText: true } });

            if (now && now.fullText !== stored.fullText) return STALE;
          }

          return refusedOrMissing(d.delegate(), id);
        }
      };

      let updated = await attempt();

      for (let tries = 1; updated === STALE; tries += 1) {
        if (tries >= UPDATE_TRIES)
          throw new ApiError(
            httpStatus.CONFLICT,
            "The record is being changed by someone else, please try again"
          );

        updated = await attempt();
      }

      const row = await finish(updated as R, "update");

      return outputOrNotFound(row) as R;
    },

    /** `client` is the transaction's client when the delete is one step of a larger transaction */
    async delete(
      ability: AppAbility,
      id: number,
      client?: ApiDbClient
    ): Promise<R> {
      const before = await policyRowOf(await loadBefore(id));

      if (!ability.can("delete", caslSubject(d.model, before)))
        throw authorizationRejected();

      const where = writeWhere(ability, "delete", id);

      const inTransaction = async (tx: ApiTransactionClient) => {
        // the row is locked first, as an update does, so a delete and an
        // update of one record never wait for each other's rows
        if (d.lockOnUpdate)
          await tx.$queryRaw`SELECT "id" FROM ${Prisma.raw(`"${d.prismaModel}"`)} WHERE "id" = ${id} FOR UPDATE`;

        await d.beforeDelete?.(id, tx);

        if (d.contentImages)
          await markContentImagesDeleted(tx, {
            [modelKey(d.prismaModel)]: {
              ids: [id],
              gallery: d.contentImages.gallery,
            },
          });

        return d.delegate(tx).delete({ where });
      };

      let row: R;
      try {
        row =
          d.beforeDelete || d.contentImages
            ? client
              ? await inTransaction(client)
              : await getPrismaClient().$transaction(inTransaction)
            : await d.delegate(client).delete({ where });
      } catch (err) {
        if (isRecordNotFound(err)) return refusedOrMissing(d.delegate(), id);
        if (d.inUseMessage && (err as { code?: string })?.code === "P2003")
          throw new ApiError(httpStatus.BAD_REQUEST, d.inUseMessage);
        throw err;
      }

      if (d.afterDelete) await d.afterDelete(row);

      return outputOrNotFound(row) as R;
    },

    /** hands the rows of one owner to another; the caller needs the right to update them */
    async changeOwner(
      ability: AppAbility,
      oldOwnerId: number,
      newOwnerId: number,
      client?: ApiDbClient
    ): Promise<number> {
      const where = policyWhere(ability, "update");
      if (where === null) throw authorizationRejected();

      const column = d.owner?.column ?? "ownerId";
      const result = await d.delegate(client).updateMany({
        data: { [column]: newOwnerId },
        where: { [column]: oldOwnerId, AND: [where] },
      });

      return result.count;
    },
  };
};
