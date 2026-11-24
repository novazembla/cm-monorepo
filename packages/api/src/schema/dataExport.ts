import { parseResolveInfo } from "graphql-parse-resolve-info";
import dedent from "dedent";
import httpStatus from "http-status";
import {
  DataExportStatus,
  caslSubject,
  defineSystemAbility,
} from "@culturemap/core";
import type {
  DataExport as DataExportRow,
  Prisma,
} from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import { authorizeAbility, requestedPageSize } from "./helpers/index.js";
import type { ResolverContext } from "./context.js";
import { authorizationRejected } from "../errors/index.js";
import { daoDataExport, daoDataExportCheckFilters } from "../dao/index.js";
import { dataExportDelete } from "../services/serviceDataExport.js";

import { builder } from "./builder.js";
import { listArgs } from "./fields.js";
import { File } from "./file.js";
import type { FileShape } from "./file.js";
import { BooleanResult } from "./shared.js";

/**
 * The stored export decides: a caller who may not act on an existing export is
 * refused; an unknown id passes, so the resolver answers "Not found".
 */
const authorizeStoredExport = async (
  ctx: ResolverContext,
  action: "read" | "delete",
  id: number
) => {
  authorizeAbility(ctx, action, "DataExport");

  const [stored] = await daoDataExport.query(defineSystemAbility(), {
    where: { id },
    pageSize: 1,
  });

  if (stored && !ctx.ability.can(action, caslSubject("DataExport", stored)))
    throw authorizationRejected();

  return true;
};

/** An export row as the data layer returns it, with the file when a query included it. */
export type DataExportShape = DataExportRow & { file?: FileShape | null };

export const DataExport = builder
  .objectRef<DataExportShape>("DataExport")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id", { nullable: false }),
      title: t.expose("title", { type: "JSON" }),
      lang: t.exposeString("lang"),
      type: t.exposeString("type"),
      log: t.expose("log", { type: "JSON" }),
      errors: t.expose("errors", { type: "JSON" }),
      meta: t.expose("meta", { type: "JSON" }),
      status: t.exposeInt("status"),
      file: t.field({ type: File, resolve: (p) => p.file }),
      createdAt: t.expose("createdAt", { type: "DateTime" }),
      updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    }),
  });

const DataExportQueryResult = builder
  .objectRef<{ totalCount?: number; dataExports?: DataExportShape[] }>(
    "DataExportQueryResult"
  )
  .implement({
    description: dedent`
      List all the location exports in the database.     
    `,
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      dataExports: t.field({
        type: [DataExport],
        nullable: { list: true, items: true },
        resolve: (p) => p.dataExports,
      }),
    }),
  });

const DataExportUpsertInput = builder.inputType("DataExportUpsertInput", {
  fields: (t) => ({
    title: t.string({ required: true }),
    type: t.string({ required: true }),
    lang: t.string(),
    meta: t.field({ type: "JSON" }),
  }),
});

builder.queryFields((t) => ({
  dataExports: t.field({
    type: DataExportQueryResult,
    args: listArgs(t.arg),
    // the rules limit the rows: every export of the type, or the caller's own
    authScopes: (_parent, args, ctx) => ({
      ability: {
        action: "read",
        subject: caslSubject("DataExport", {
          type: args?.where?.type ?? "none",
          ownerId: ctx.apiUser?.id,
        }),
      },
    }),
    resolve: async (_root, args, ctx, info) => {
      const pRI = parseResolveInfo(info);

      let totalCount;
      let dataExports;
      let include: Prisma.DataExportInclude = {};
      const where: Prisma.DataExportWhereInput = {
        ...args.where,
        status: {
          not: {
            in: [DataExportStatus.DELETED],
          },
        },
      };

      if ((pRI?.fieldsByTypeName?.DataExportQueryResult as any)?.totalCount) {
        // the count is not limited by the filter or by the rules
        totalCount = await daoDataExport.count(defineSystemAbility(), {});

        if (totalCount === 0)
          return {
            totalCount,
            dataExports: [],
          };
      }

      if ((pRI?.fieldsByTypeName?.DataExportQueryResult as any)?.dataExports)
        dataExports = await daoDataExport.query(ctx.ability, {
          where,
          include: Object.keys(include).length > 0 ? include : undefined,
          orderBy: args.orderBy,
          pageIndex: args.pageIndex as number,
          pageSize: requestedPageSize(args, info) as number,
        });

      return {
        totalCount,
        dataExports,
      };
    },
  }),

  dataExportRead: t.field({
    type: DataExport,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      type: t.arg.string({ required: true }),
    },
    // the record decides: its stored type and owner, not the type the client sends
    authScopes: (_parent, args, ctx) => ({
      rule: () => authorizeStoredExport(ctx, "read", args.id),
    }),
    resolve: async (_root, args, ctx) => {
      return daoDataExport.getById(ctx.ability, args.id, {
        include: { file: true },
      });
    },
  }),
}));

builder.mutationFields((t) => ({
  dataExportCreate: t.field({
    type: DataExport,
    nullable: false,
    args: {
      data: t.arg({ type: DataExportUpsertInput, required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      ability: {
        action: "create",
        subject: caslSubject("DataExport", {
          type: args?.data?.type ?? "none",
          ownerId: ctx.apiUser?.id,
        }),
      },
    }),
    resolve: async (_root, args, ctx) => {
      // the stored filter runs later, so it gets the list rules now
      daoDataExportCheckFilters(ctx.ability, args.data.type, args.data.meta);

      const location = await daoDataExport.create(ctx.ability, {
        ...args.data,
        lang: args.data?.lang ?? "en",
        type: args.data?.type ?? "none",
        owner: {
          connect: {
            id: ctx?.apiUser?.id ?? 0,
          },
        },
        status: DataExportStatus.PROCESS,
      });

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return location;
    },
  }),

  dataExportDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      type: t.arg.string({ required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () => authorizeStoredExport(ctx, "delete", args.id),
    }),
    resolve: async (_root, args, ctx) => {
      const location = await dataExportDelete(ctx.ability, args.id);

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),
}));
