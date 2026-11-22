import httpStatus from "http-status";
import { Prisma } from "@prisma/client";
import {
  PublishStatus,
  caslSubject,
  filteredOutputByBlacklist,
} from "@culturemap/core";
import type { AppAbility, AppSubjectName } from "@culturemap/core";

import { ApiError, filteredOutputByBlacklistOrNotFound } from "../utils";
import { authorizationRejected } from "../errors";
import { getApiConfig } from "../config";
import { getPrismaClient } from "../db/client";
import type { CulturemapScopes } from "../config";
import {
  daoSharedCheckSlugUnique,
  daoSharedGenerateFullText,
  daoSharedMapJsonToTranslatedColumns,
} from "./shared";
import {
  abilityWhere,
  andWhere,
  assertCan,
  isRecordNotFound,
  isUnrestricted,
  readShape,
  refusedOrMissing,
} from "./ability";

type Row = Record<string, any>;
type Where = Record<string, any>;

export type IncludeView = "public" | "editorial";

export interface ModelDeclaration<R extends Row = Row> {
  /** the Prisma model, which is also the subject of the rules */
  model: AppSubjectName;
  /** read at call time, so tests and scripts get the client in use; inside a transaction the transaction client is passed */
  delegate: (client?: any) => any;
  /** the columns of the model: only these take part in the before/after check */
  scalarFields: readonly string[];
  privateKeysScope: CulturemapScopes;
  translatedColumns?: string[];
  fullTextKeys?: string[];
  /** the slug check is a data rule, not a visibility rule: it always sees every row */
  slug?: { uniqueInObject: boolean };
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
  /** the row a create starts from, e.g. `{ isImported: false }` */
  createDefaults?: Partial<R>;
  /** an owner's save of a published record sends it back to review */
  reviewOnSave?: true;
  /** drops the client keys that the rules decide */
  readOverrides?: (clientWhere: Where, ability: AppAbility) => Where;
  /** per use (list, single, ...): the include of the requested fields */
  includes?: Record<
    string,
    (fields: Set<string>, view: IncludeView, ability: AppAbility) => any
  >;
  /** follow-up work after a create or update; a returned row replaces the written one in the answer */
  afterWrite?: (row: R, action: "create" | "update") => Promise<R | void>;
  /** runs in the same transaction as the delete: a refused delete leaves its work undone */
  beforeDelete?: (id: number, tx: any) => Promise<void>;
  /** runs after the row is gone, e.g. to remove its files; the deleted row is passed */
  afterDelete?: (row: R) => Promise<void>;
}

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
    if (
      Object.prototype.hasOwnProperty.call(out, column) &&
      out[column] === null
    )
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

const notFound = () => new ApiError(httpStatus.NOT_FOUND, "Not found");

/**
 * The generic data layer of one model: every read and write takes the
 * caller's ability, builds its `where` from the rules and checks writes
 * against the rules. Only `dao/` touches Prisma.
 */
export const defineModelDao = <R extends Row = Row>(d: ModelDeclaration<R>) => {
  const privateKeys = () =>
    getApiConfig().db.privateJSONDataKeys[d.privateKeysScope];

  const output = (rows: any) => filteredOutputByBlacklist(rows, privateKeys());
  const outputOrNotFound = (row: any) =>
    filteredOutputByBlacklistOrNotFound(row, privateKeys());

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
        ? daoSharedMapJsonToTranslatedColumns({ ...data }, d.translatedColumns)
        : data
    );

  const checkSlug = async (data: Row, id?: number) => {
    if (!d.slug) return;

    const result = await daoSharedCheckSlugUnique(
      d.delegate().findMany,
      data.slug,
      d.slug.uniqueInObject,
      id
    );

    if (!result.ok)
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `Slug is not unique in [${Object.keys(result.errors).join(",")}]`
      );
  };

  const prepareData = (data: Row): Row => {
    const mapped = d.translatedColumns
      ? daoSharedMapJsonToTranslatedColumns({ ...data }, d.translatedColumns)
      : { ...data };

    const withFullText = d.fullTextKeys
      ? {
          ...mapped,
          fullText: daoSharedGenerateFullText(
            mapped,
            d.fullTextKeys,
            d.translatedColumns
          ),
        }
      : mapped;

    return jsonNullToDbNull(withFullText, d.jsonColumns);
  };

  const pageOf = (pageIndex?: number, pageSize?: number) => {
    const size = pageSize ?? getApiConfig().db.defaultPageSize;
    return {
      skip: (pageIndex ?? 0) * size,
      take: Math.min(size, getApiConfig().db.maxPageSize),
    };
  };

  /** runs the follow-up work of a write; its row, when it returns one, is the answer */
  const finish = async (row: any, action: "create" | "update") => {
    if (!row || !d.afterWrite) return row;

    return (await d.afterWrite(row, action)) ?? row;
  };

  const loadBefore = async (id: number): Promise<Row> => {
    const before = await d.delegate().findUnique({ where: { id } });
    if (!before) throw notFound();
    return before;
  };

  /** the row the rules are checked against: the parent row for dependent rows */
  const policyRowOf = async (row: Row): Promise<Row> => {
    if (!d.policyParent) return row;

    const parent = await d.policyParent.load(row[d.policyParent.column]);
    if (!parent) throw notFound();

    return parent;
  };

  /** the parent row of a row that does not exist yet: `{ relation: { connect: { id } } }` */
  const policyRowOfNew = async (data: Row): Promise<Row> => {
    const relation = d.policyParent!.relation;
    const connect = data[relation]?.connect;
    const keys =
      connect && typeof connect === "object" ? Object.keys(connect) : [];

    if (keys.length !== 1 || keys[0] !== "id" || !Number.isInteger(connect.id))
      throw new ApiError(
        httpStatus.UNPROCESSABLE_ENTITY,
        `Invalid ${relation} input`
      );

    const parent = await d.policyParent!.load(connect.id);
    if (!parent) throw notFound();

    return parent;
  };

  return {
    /** the include of the fields a resolver asked for, for one use (list, single, ...) */
    includeFor(use: string, ability: AppAbility, fields: Set<string>): any {
      const view: IncludeView = readShape(ability, d.model).publishedOnly
        ? "public"
        : "editorial";
      return d.includes?.[use]?.(fields, view, ability);
    },

    async query(
      ability: AppAbility,
      a: {
        where?: Where | null;
        include?: any;
        select?: any;
        orderBy?: any;
        pageIndex?: number;
        pageSize?: number;
        /** every matching row, for the few-rows models and housekeeping; no page */
        unbounded?: true;
      } = {}
    ): Promise<R[]> {
      const where = readWhere(ability, a.where);
      if (where === null) return [];

      const rows = await d.delegate().findMany({
        where,
        ...(a.select ? { select: a.select } : { include: a.include }),
        orderBy: a.orderBy,
        ...(a.unbounded ? {} : pageOf(a.pageIndex, a.pageSize)),
      });

      return output(rows);
    },

    async count(
      ability: AppAbility,
      clientWhere?: Where | null
    ): Promise<number> {
      const where = readWhere(ability, clientWhere);
      if (where === null) return 0;

      return d.delegate().count({ where });
    },

    async getFirst(
      ability: AppAbility,
      clientWhere: Where | null | undefined,
      a: { include?: any; select?: any } = {}
    ): Promise<R> {
      const where = readWhere(ability, clientWhere);
      if (where === null) throw notFound();

      const row = await d.delegate().findFirst({
        where,
        ...(a.select ? { select: a.select } : { include: a.include }),
      });

      return outputOrNotFound(row);
    },

    async getById(
      ability: AppAbility,
      id: number,
      a: { include?: any; select?: any } = {}
    ): Promise<R> {
      const where = readWhere(ability, { id });
      if (where === null) throw notFound();

      const row = await d.delegate().findFirst({
        where,
        ...(a.select ? { select: a.select } : { include: a.include }),
      });

      return outputOrNotFound(row);
    },

    async create(ability: AppAbility, data: Row): Promise<R> {
      const ownerId = d.owner ? ownerIdOf(data[d.owner.relation]) : undefined;

      let before = { ...d.createDefaults } as Row;
      let after: Row = {
        ...before,
        ...mappedScalarsOf(data),
        ...(ownerId !== undefined ? { [d.owner!.column]: ownerId } : {}),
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

      await checkSlug(input);

      const created = await d.delegate().create({ data: prepareData(input) });

      const row = await finish(created, "create");

      return outputOrNotFound(row);
    },

    async update(ability: AppAbility, id: number, data: Row): Promise<R> {
      const input: Row = { ...data };
      const ownerId = d.owner
        ? input[d.owner.relation] === undefined
          ? undefined
          : ownerIdOf(input[d.owner.relation])
        : undefined;

      const stored = await loadBefore(id);

      // a row stays with its parent: moving it would need the rules of the new parent too
      if (d.policyParent) {
        const { relation, column } = d.policyParent;
        const movedTo =
          input[relation] !== undefined
            ? input[relation]?.connect?.id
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
            ...(ownerId !== undefined ? { [d.owner!.column]: ownerId } : {}),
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

      assertCan(ability, "update", d.model, before, after);

      await checkSlug(input, id);

      let updated;
      try {
        updated = await d.delegate().update({
          where: writeWhere(ability, "update", id),
          data: prepareData(input),
        });
      } catch (err) {
        if (isRecordNotFound(err)) return refusedOrMissing(d.delegate(), id);
        throw err;
      }

      const row = await finish(updated, "update");

      return outputOrNotFound(row);
    },

    async delete(ability: AppAbility, id: number): Promise<R> {
      const before = await policyRowOf(await loadBefore(id));

      if (!ability.can("delete", caslSubject(d.model, before)))
        throw authorizationRejected();

      const where = writeWhere(ability, "delete", id);

      let row;
      try {
        row = d.beforeDelete
          ? await getPrismaClient().$transaction(async (tx: any) => {
              await d.beforeDelete!(id, tx);

              return d.delegate(tx).delete({ where });
            })
          : await d.delegate().delete({ where });
      } catch (err) {
        if (isRecordNotFound(err)) return refusedOrMissing(d.delegate(), id);
        throw err;
      }

      if (d.afterDelete) await d.afterDelete(row);

      return outputOrNotFound(row);
    },

    /** hands the rows of one owner to another; the caller needs the right to update them */
    async changeOwner(
      ability: AppAbility,
      oldOwnerId: number,
      newOwnerId: number
    ): Promise<number> {
      const where = policyWhere(ability, "update");
      if (where === null) throw authorizationRejected();

      const column = d.owner?.column ?? "ownerId";
      const result = await d.delegate().updateMany({
        data: { [column]: newOwnerId },
        where: { [column]: oldOwnerId, AND: [where] },
      });

      return result.count;
    },
  };
};
