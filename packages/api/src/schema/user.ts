import dedent from "dedent";
import httpStatus from "http-status";
import {
  filteredOutputByWhitelist,
  defineSystemAbility,
} from "@culturemap/core";
import type { AppScopes } from "@culturemap/core";
import type { User as UserRow } from "../generated/prisma/client.js";

import {
  userRegister,
  userRead,
  userCreate,
  userUpdate,
  userDelete,
  userProfileUpdate,
  userProfilePasswordUpdate,
} from "../services/serviceUser.js";
import {
  tokenProcessRefreshToken,
  tokenClearRefreshToken,
} from "../services/serviceToken.js";
import { ApiError } from "../utils/index.js";
import {
  authorizeApiUser,
  isCurrentApiUser,
  isNotCurrentApiUser,
  requestedPageSize,
} from "./helpers/index.js";
import { getApiConfig } from "../config/index.js";
import {
  daoUser,
  daoUserQueryAuthors,
  daoUserQueryFirst,
  daoImage,
  daoUserProfileImageDelete,
} from "../dao/index.js";

import { AuthPayload } from "./auth.js";
import { builder } from "./builder.js";
import { listArgs } from "./fields.js";
import { Image } from "./image.js";
import { BooleanResult } from "./shared.js";

/** A user row as the data layer returns it. */
export type UserShape = UserRow;

const UserBaseNode = builder.interfaceRef<UserShape>("UserBaseNode").implement({
  resolveType: (data) =>
    typeof (data as any).role !== "undefined" ? "User" : "ProfileUser",
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    profileImageId: t.exposeInt("profileImageId"),
    firstName: t.exposeString("firstName"),
    lastName: t.exposeString("lastName"),
    email: t.expose("email", { type: "EmailAddress" }),
    emailVerified: t.exposeBoolean("emailVerified"),
  }),
});

export const User = builder.objectRef<UserShape>("User").implement({
  interfaces: [UserBaseNode],
  fields: (t) => ({
    role: t.exposeString("role"),
    userBanned: t.exposeBoolean("userBanned"),
    ownsEventImports: t.exposeBoolean("ownsEventImports"),
    ownsContentOnDelete: t.exposeBoolean("ownsContentOnDelete"),
    ownsSubmittedSuggestions: t.exposeBoolean("ownsSubmittedSuggestions"),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
  }),
});

const AdminUser = builder
  .objectRef<Pick<UserShape, "id" | "firstName" | "lastName">>("AdminUser")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id"),
      firstName: t.exposeString("firstName"),
      lastName: t.exposeString("lastName"),
    }),
  });

const ProfileUser = builder.objectRef<UserShape>("ProfileUser").implement({
  interfaces: [UserBaseNode],
  fields: (t) => ({
    profileImage: t.field({
      type: Image,
      resolve: async (parent, _args, ctx) => {
        if (parent?.profileImageId)
          return daoImage.getById(ctx.ability, parent.profileImageId);

        return null;
      },
    }),
  }),
});

const UsersQueryResult = builder
  .objectRef<{ totalCount?: number; users?: UserShape[] }>("UsersQueryResult")
  .implement({
    description: dedent`
      TODO: write better descriptions
      last item in the list. Pass this cuSimple wrapper around our list of launches that contains a cursor to the
      last item in the list. Pass this cursor to the launches query to fetch results
      after these.
    `,
    fields: (t) => ({
      totalCount: t.exposeInt("totalCount"),
      users: t.field({
        type: [User],
        nullable: { list: true, items: true },
        resolve: (p) => p.users,
      }),
    }),
  });

const UserSignupInput = builder.inputType("UserSignupInput", {
  fields: (t) => ({
    firstName: t.string({ required: true }),
    lastName: t.string({ required: true }),
    email: t.field({ type: "EmailAddress", required: true }),
    password: t.string({ required: true }),
    acceptedTerms: t.boolean({ required: true }),
  }),
});

const UserProfileUpdateInput = builder.inputType("UserProfileUpdateInput", {
  fields: (t) => ({
    firstName: t.string({ required: true }),
    lastName: t.string({ required: true }),
    email: t.field({ type: "EmailAddress", required: true }),
  }),
});

const UserCreateInput = builder.inputType("UserCreateInput", {
  fields: (t) => ({
    firstName: t.string({ required: true }),
    lastName: t.string({ required: true }),
    email: t.string({ required: true }),
    password: t.string({ required: true }),
    role: t.string({ required: true }),
    userBanned: t.boolean({ required: true }),
    ownsEventImports: t.boolean({ required: true }),
    ownsContentOnDelete: t.boolean({ required: true }),
    ownsSubmittedSuggestions: t.boolean({ required: true }),
    acceptedTerms: t.boolean({ required: true }),
  }),
});

const UserUpdateInput = builder.inputType("UserUpdateInput", {
  fields: (t) => ({
    firstName: t.string({ required: true }),
    lastName: t.string({ required: true }),
    email: t.string({ required: true }),
    role: t.string({ required: true }),
    userBanned: t.boolean({ required: true }),
    ownsEventImports: t.boolean({ required: true }),
    ownsContentOnDelete: t.boolean({ required: true }),
    ownsSubmittedSuggestions: t.boolean({ required: true }),
  }),
});

builder.queryFields((t) => ({
  users: t.field({
    type: UsersQueryResult,
    args: listArgs(t.arg),
    authScopes: { permission: "userRead" },
    resolve: async (_root, args, ctx, info) => {
      const totalCount = await daoUser.count(ctx.ability, args.where);
      let users: UserRow[] = [];

      if (totalCount)
        users = await daoUser.query(ctx.ability, {
          where: args.where,
          orderBy: args.orderBy,
          pageIndex: args.pageIndex as number,
          pageSize: requestedPageSize(args, info) as number,
        });

      return {
        totalCount,
        users,
      };
    },
  }),

  adminUsers: t.field({
    type: [AdminUser],
    nullable: { list: true, items: true },
    deprecationReason:
      "A publicly accessible list Lists all users that have a the given roles",
    args: {
      roles: t.arg({
        type: ["String"],
        required: { list: true, items: false },
      }),
    },
    // the staff may list everyone, a contributor sees themselves, the plain role user nobody
    authScopes: { ability: { action: "read", subject: "Author" } },
    resolve: async (_root, args, ctx) => {
      const users = await daoUserQueryAuthors(
        ctx.ability,
        (args.roles ?? []) as string[]
      );

      return filteredOutputByWhitelist(users, ["id", "firstName", "lastName"]);
    },
  }),

  userRead: t.field({
    type: User,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      id: t.arg.int({ required: true }),
    },
    authScopes: { permission: "userRead" },
    resolve: async (_root, args, ctx) => {
      return userRead(ctx.ability, args.id);
    },
  }),

  userProfileRead: t.field({
    type: ProfileUser,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      id: t.arg.int({ required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () =>
        authorizeApiUser(ctx, "profileRead") && isCurrentApiUser(ctx, args.id),
    }),
    resolve: async (_root, args, ctx) => {
      return userRead(ctx.ability, args.id);
    },
  }),
}));

builder.mutationFields((t) => ({
  userSignup: t.field({
    type: AuthPayload,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      data: t.arg({ type: UserSignupInput, required: true }),
    },
    authScopes: () => ({
      rule: () => {
        const apiConfig = getApiConfig();
        return apiConfig.enablePublicRegistration;
      },
    }),
    resolve: async (_root, args, { res }) => {
      // the e-mail scalar is typed loosely, so the input shape is stated here
      const authPayload = await userRegister(
        args.scope as AppScopes,
        args.data as Parameters<typeof userRegister>[1]
      );

      if (!authPayload)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Signup Failed");

      return tokenProcessRefreshToken(res, authPayload);
    },
  }),

  userProfileUpdate: t.field({
    type: User,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      id: t.arg.int({ required: true }),
      data: t.arg({ type: UserProfileUpdateInput, required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () =>
        authorizeApiUser(ctx, "profileUpdate") &&
        isCurrentApiUser(ctx, args.id),
    }),
    resolve: async (_root, args, ctx) => {
      const user = await userProfileUpdate(
        ctx.ability,
        args.scope as AppScopes,
        args.id,
        args.data
      );

      if (!user)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return user;
    },
  }),

  userProfilePasswordUpdate: t.field({
    type: User,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      id: t.arg.int({ required: true }),
      password: t.arg.string({ required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () =>
        authorizeApiUser(ctx, "profileUpdate") &&
        isCurrentApiUser(ctx, args.id),
    }),
    resolve: async (_root, args, { res, ability }) => {
      const user = await userProfilePasswordUpdate(
        ability,
        args.scope as AppScopes,
        args.id,
        args.password
      );

      if (!user)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      tokenClearRefreshToken(res);

      return user;
    },
  }),

  userCreate: t.field({
    type: User,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      data: t.arg({ type: UserCreateInput, required: true }),
    },
    authScopes: { permission: "userCreate" },
    resolve: async (_root, args, ctx) => {
      const user = await userCreate(
        ctx.ability,
        args.scope as AppScopes,
        args.data
      );

      if (!user)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Creation failed");

      return user;
    },
  }),

  userUpdate: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      id: t.arg.int({ required: true }),
      data: t.arg({ type: UserUpdateInput, required: true }),
    },
    authScopes: { permission: "userUpdate" },
    resolve: async (_root, args, ctx) => {
      const user = await userUpdate(
        ctx.ability,
        args.scope as AppScopes,
        args.id,
        args.data
      );

      if (!user)
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Update failed");

      return { result: true };
    },
  }),

  userProfileImageDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      id: t.arg.int({ required: true }),
    },
    // the lookup runs inside the check: a failing lookup refuses the field
    // like any other failing check
    authScopes: (_parent, args, ctx) => ({
      rule: async () => {
        // finds whose image it is; whether the caller may touch it is decided below
        const user = await daoUserQueryFirst(defineSystemAbility(), {
          profileImageId: args.id,
        });

        if (user) {
          return (
            authorizeApiUser(ctx, "profileUpdate") &&
            isCurrentApiUser(ctx, user.id)
          );
        }

        return false;
      },
    }),
    resolve: async (_root, args, ctx) => {
      const user = await daoUserProfileImageDelete(
        ctx.ability,
        args.id,
        ctx?.apiUser?.id ?? 0
      );

      if (!user)
        throw new ApiError(
          httpStatus.INTERNAL_SERVER_ERROR,
          "Profile image delete failed"
        );

      return { result: true };
    },
  }),

  userDelete: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      id: t.arg.int({ required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () =>
        authorizeApiUser(ctx, "userDelete") &&
        isNotCurrentApiUser(ctx, args.id),
    }),
    resolve: async (_root, args, ctx) => {
      const user = await userDelete(
        ctx.ability,
        args.scope as AppScopes,
        args.id,
        ctx?.apiUser?.id ?? 0
      );

      if (!user)
        throw new ApiError(
          httpStatus.INTERNAL_SERVER_ERROR,
          "User delete failed"
        );

      return { result: true };
    },
  }),
}));
