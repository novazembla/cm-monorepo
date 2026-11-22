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
  afterWrite?: (row: R) => Promise<void>;
  /** runs in the same transaction as the delete: a refused delete leaves its work undone */
  beforeDelete?: (id: number, tx: any) => Promise<void>;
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

  const readWhere = (ability: AppAbility, clientWhere?: Where | null) => {
    const policy = abilityWhere(ability, "read", d.model);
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
    const policy = abilityWhere(ability, action, d.model);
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

  const loadBefore = async (id: number): Promise<Row> => {
    const before = await d.delegate().findUnique({ where: { id } });
    if (!before) throw notFound();
    return before;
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
      } = {}
    ): Promise<R[]> {
      const where = readWhere(ability, a.where);
      if (where === null) return [];

      const rows = await d.delegate().findMany({
        where,
        ...(a.select ? { select: a.select } : { include: a.include }),
        orderBy: a.orderBy,
        ...pageOf(a.pageIndex, a.pageSize),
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

      const before = { ...d.createDefaults } as Row;
      const after: Row = {
        ...before,
        ...mappedScalarsOf(data),
        ...(ownerId !== undefined ? { [d.owner!.column]: ownerId } : {}),
      };

      assertCan(ability, "create", d.model, before, after);

      await checkSlug(data);

      const row = await d.delegate().create({ data: prepareData(data) });

      if (row && d.afterWrite) await d.afterWrite(row);

      return outputOrNotFound(row);
    },

    async update(ability: AppAbility, id: number, data: Row): Promise<R> {
      const input: Row = { ...data };
      const ownerId = d.owner
        ? input[d.owner.relation] === undefined
          ? undefined
          : ownerIdOf(input[d.owner.relation])
        : undefined;

      const before = await loadBefore(id);

      // the row exists, so a refusal is "Access Denied"
      if (!ability.can("update", caslSubject(d.model, before)))
        throw authorizationRejected();

      const after: Row = {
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

      let row;
      try {
        row = await d.delegate().update({
          where: writeWhere(ability, "update", id),
          data: prepareData(input),
        });
      } catch (err) {
        if (isRecordNotFound(err)) return refusedOrMissing(d.delegate(), id);
        throw err;
      }

      if (row && d.afterWrite) await d.afterWrite(row);

      return outputOrNotFound(row);
    },

    async delete(ability: AppAbility, id: number): Promise<R> {
      const before = await loadBefore(id);

      if (!ability.can("delete", caslSubject(d.model, before)))
        throw authorizationRejected();

      let row;
      try {
        row = await getPrismaClient().$transaction(async (tx: any) => {
          if (d.beforeDelete) await d.beforeDelete(id, tx);

          return d.delegate(tx).delete({
            where: writeWhere(ability, "delete", id),
          });
        });
      } catch (err) {
        if (isRecordNotFound(err)) return refusedOrMissing(d.delegate(), id);
        throw err;
      }

      return outputOrNotFound(row);
    },
  };
};
