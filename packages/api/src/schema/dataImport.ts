import { parseResolveInfo } from "graphql-parse-resolve-info";
import dedent from "dedent";
import httpStatus from "http-status";
import {
  DataImportStatus,
  caslSubject,
  defineSystemAbility,
} from "@culturemap/core";
import type {
  DataImport as DataImportRow,
  Prisma,
} from "../generated/prisma/client.js";

import { ApiError } from "../utils/index.js";
import { requestedPageSize } from "./helpers/index.js";
import { daoDataImport, daoFile, daoFileSetToDelete } from "../dao/index.js";
import { authorizationRejected } from "../errors/index.js";
import { dataImportDelete } from "../services/serviceDataImport.js";

import { builder } from "./builder.js";
import { listArgs } from "./fields.js";
import { File } from "./file.js";
import type { FileShape } from "./file.js";
import { BooleanResult } from "./shared.js";

/** An import row as the data layer returns it, with the file when a query included it. */
export type DataImportShape = DataImportRow & { file?: FileShape | null };

export const DataImport = builder
  .objectRef<DataImportShape>("DataImport")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id", { nullable: false }),
      title: t.expose("title", { type: "JSON" }),
      log: t.expose("log", { type: "JSON" }),
      errors: t.expose("errors", { type: "JSON" }),
      warnings: t.expose("warnings", { type: "JSON" }),
      mapping: t.expose("mapping", { type: "JSON" }),
      status: t.exposeInt("status"),
      file: t.field({ type: File, resolve: (p) => p.file }),
      lang: t.exposeString("lang"),
      createdAt: t.expose("createdAt", { type: "DateTime" }),
      updatedAt: t.expose("updatedAt", { type: "DateTime" }),
    }),
  });

const DataImportQueryResult = builder
  .objectRef<{ totalCount?: number; dataImports?: DataImportShape[] }>(
    "DataImportQueryResult"
  )
  .implement({
    description: dedent`
      List all the imports in the database.     
    `,
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      dataImports: t.field({
        type: [DataImport],
        nullable: { list: true, items: true },
        resolve: (p) => p.dataImports,
      }),
    }),
  });

const DataImportUpsertInput = builder.inputType("DataImportUpsertInput", {
  fields: (t) => ({
    title: t.string({ required: true }),
    type: t.string({ required: true }),
    log: t.field({ type: "JSON" }),
    errors: t.field({ type: "JSON" }),
    warnings: t.field({ type: "JSON" }),
    mapping: t.field({ type: "JSON" }),
    lang: t.string(),
    status: t.int({ required: true }),
  }),
});

builder.queryFields((t) => ({
  dataImports: t.field({
    type: DataImportQueryResult,
    args: listArgs(t.arg),
    // imports are for those who may update every record of the asked type
    authScopes: (_parent, args) => ({
      ability: {
        action: "read",
        subject: caslSubject("DataImport", {
          type: args?.where?.type ?? "none",
        }),
      },
    }),
    resolve: async (_root, args, ctx, info) => {
      const pRI = parseResolveInfo(info);

      let totalCount;
      let dataImports;
      let include: Prisma.DataImportInclude = {};
      const where: Prisma.DataImportWhereInput = {
        ...args.where,
        status: {
          not: {
            in: [DataImportStatus.DELETED],
          },
        },
      };

      if ((pRI?.fieldsByTypeName?.DataImportQueryResult as any)?.totalCount) {
        totalCount = await daoDataImport.count(ctx.ability, where);

        if (totalCount === 0)
          return {
            totalCount,
            dataImports: [],
          };
      }

      if ((pRI?.fieldsByTypeName?.DataImportQueryResult as any)?.dataImports)
        dataImports = await daoDataImport.query(ctx.ability, {
          where,
          include: Object.keys(include).length > 0 ? include : undefined,
          orderBy: args.orderBy,
          pageIndex: args.pageIndex as number,
          pageSize: requestedPageSize(args, info) as number,
        });

      return {
        totalCount,
        dataImports,
      };
    },
  }),

  dataImportRead: t.field({
    type: DataImport,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      type: t.arg.string({ required: true }),
    },
    // the record decides: its stored type, not the type the client sends
    authScopes: { ability: { action: "read", subject: "DataImport" } },
    resolve: async (_root, args, ctx) => {
      return daoDataImport.getById(ctx.ability, args.id, {
        include: { file: true },
      });
    },
  }),
}));

builder.mutationFields((t) => ({
  dataImportCreate: t.field({
    type: DataImport,
    nullable: false,
    args: {
      data: t.arg({ type: DataImportUpsertInput, required: true }),
    },
    authScopes: (_parent, args) => ({
      ability: {
        action: "create",
        subject: caslSubject("DataImport", {
          type: args?.data?.type ?? "none",
        }),
      },
    }),
    resolve: async (_root, args, ctx) => {
      const location = await daoDataImport.create(ctx.ability, {
        ...args.data,
        lang: args.data?.lang ?? "en",
        owner: {
          connect: {
            id: ctx?.apiUser?.id ?? 0,
          },
        },
      });

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return location;
    },
  }),

  dataImportUpdate: t.field({
    type: DataImport,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      data: t.arg({ type: DataImportUpsertInput, required: true }),
    },
    authScopes: { ability: { action: "update", subject: "DataImport" } },
    resolve: async (_root, args, ctx) => {
      const location = await daoDataImport.update(ctx.ability, args.id, {
        ...args.data,
        lang: undefined,
      });

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return location;
    },
  }),

  dataImportFileDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      type: t.arg.string({ required: true }),
    },
    authScopes: { ability: { action: "delete", subject: "DataImport" } },
    resolve: async (_root, args, ctx) => {
      const fileInDb = await daoFile.getById(ctx.ability, args.id, {
        include: { dataImports: true },
      });

      if (!fileInDb)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      const dataImports: DataImportRow[] = Array.isArray(
        (fileInDb as { dataImports?: DataImportRow[] })?.dataImports
      )
        ? (fileInDb as unknown as { dataImports: DataImportRow[] }).dataImports
        : [];

      // the imports that use the file decide who may delete it
      if (
        dataImports.some(
          (imp) => !ctx.ability.can("delete", caslSubject("DataImport", imp))
        )
      )
        throw authorizationRejected();

      if (dataImports.length > 0)
        await daoDataImport.update(ctx.ability, dataImports[0].id, {
          log: [],
          errors: [],
          mapping: [],
          warnings: [],
          status: DataImportStatus.CREATED,
        });

      // the right to delete the import covers its file
      const file = await daoFileSetToDelete(
        dataImports.length > 0 ? defineSystemAbility() : ctx.ability,
        fileInDb.id
      );

      if (!file)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),

  dataImportDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
      type: t.arg.string({ required: true }),
    },
    authScopes: { ability: { action: "delete", subject: "DataImport" } },
    resolve: async (_root, args, ctx) => {
      const location = await dataImportDelete(ctx.ability, args.id);

      if (!location)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

      return { result: true };
    },
  }),
}));
