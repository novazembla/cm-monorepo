/// <reference path="../../types/nexus-typegen.ts" />
import { parseResolveInfo } from "graphql-parse-resolve-info";

import dedent from "dedent";
import {
  objectType,
  extendType,
  inputObjectType,
  nonNull,
  intArg,
  stringArg,
  arg,
  list,
} from "nexus";
import httpStatus from "http-status";
import { ApiError } from "../../utils";

import { GQLJson } from "./nexusTypesShared";

import { authorizeAbility, requestedPageSize } from "../helpers";
import type { NexusResolverContext } from "../context";
import { authorizationRejected } from "../../errors";

import { DEFAULT_PAGE_SIZE } from "../../config";

import { daoDataExport, daoDataExportCheckFilters } from "../../dao";
import type { Prisma } from "@prisma/client";
import {
  DataExportStatus,
  caslSubject,
  defineSystemAbility,
} from "@culturemap/core";
import { dataExportDelete } from "../../services/serviceDataExport";

/**
 * The stored export decides: a caller who may not act on an existing export is
 * refused; an unknown id passes, so the resolver answers "Not found".
 */
const authorizeStoredExport = async (
  ctx: NexusResolverContext,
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

export const DataExport = objectType({
  name: "DataExport",
  definition(t) {
    t.nonNull.int("id");
    t.json("title");
    t.string("lang");
    t.string("type");
    t.json("log");
    t.json("errors");
    t.json("meta");
    t.int("status");
    t.field("file", {
      type: "File",
    });
    t.date("createdAt");
    t.date("updatedAt");
  },
});

export const DataExportQueryResult = objectType({
  name: "DataExportQueryResult",
  description: dedent`
    List all the location exports in the database.     
  `,
  definition: (t) => {
    t.int("totalCount");
    t.field("dataExports", {
      type: list("DataExport"),
    });
  },
});

export const DataExportQueries = extendType({
  type: "Query",
  definition(t) {
    t.field("dataExports", {
      type: DataExportQueryResult,

      args: {
        pageIndex: intArg({
          default: 0,
        }),
        pageSize: intArg({
          default: DEFAULT_PAGE_SIZE,
        }),
        orderBy: arg({
          type: GQLJson,
          default: undefined,
        }),
        where: arg({
          type: GQLJson,
          default: undefined,
        }),
      },

      // the rules limit the rows: every export of the type, or the caller's own
      authorize: (...[, args, ctx]) =>
        authorizeAbility(
          ctx,
          "read",
          caslSubject("DataExport", {
            type: args?.where?.type ?? "none",
            ownerId: ctx.apiUser?.id,
          })
        ),

      async resolve(...[, args, ctx, info]) {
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
    });

    t.nonNull.field("dataExportRead", {
      type: "DataExport",

      args: {
        id: nonNull(intArg()),
        type: nonNull(stringArg()),
      },

      // the record decides: its stored type and owner, not the type the client sends
      authorize: (...[, args, ctx]) =>
        authorizeStoredExport(ctx, "read", args.id),

      // resolve(root, args, ctx, info)
      async resolve(...[, args, ctx]) {
        return daoDataExport.getById(ctx.ability, args.id, {
          include: { file: true },
        });
      },
    });
  },
});

export const DataExportUpsertInput = inputObjectType({
  name: "DataExportUpsertInput",
  definition(t) {
    t.nonNull.string("title");
    t.nonNull.string("type");
    t.string("lang");
    t.json("meta");
  },
});

export const DataExportMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("dataExportCreate", {
      type: "DataExport",

      args: {
        data: nonNull("DataExportUpsertInput"),
      },

      authorize: (...[, args, ctx]) =>
        authorizeAbility(
          ctx,
          "create",
          caslSubject("DataExport", {
            type: args?.data?.type ?? "none",
            ownerId: ctx.apiUser?.id,
          })
        ),

      async resolve(...[, args, ctx]) {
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
          throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Creation failed"
          );

        return location;
      },
    });

    t.nonNull.field("dataExportDelete", {
      type: "BooleanResult",

      args: {
        id: nonNull(intArg()),
        type: nonNull(stringArg()),
      },

      authorize: (...[, args, ctx]) =>
        authorizeStoredExport(ctx, "delete", args.id),

      async resolve(...[, args, ctx]) {
        const location = await dataExportDelete(ctx.ability, args.id);

        if (!location)
          throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Delete failed");

        return { result: true };
      },
    });
  },
});
