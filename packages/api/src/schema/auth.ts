import type { AppScopes } from "@culturemap/core";

import { apiGraphQLError } from "../errors";
import {
  authLoginUserWithEmailAndPassword,
  authLogout,
  authRefresh,
  authRequestPasswordResetEmail,
  authResetPassword,
  authRequestEmailVerificationEmail,
  authVerifyEmail,
} from "../services/serviceAuth";
import {
  tokenProcessRefreshToken,
  tokenClearRefreshToken,
} from "../services/serviceToken";
import { authorizeApiUser, isCurrentApiUser } from "./helpers";
import { logger } from "../services/serviceLogging";
import type {
  AuthPayload as AuthPayloadShape,
  AuthPayloadToken as AuthPayloadTokenShape,
} from "../types/auth";

import { builder } from "./builder";
import { BooleanResult } from "./shared";

const AuthUser = builder
  .objectRef<NonNullable<AuthPayloadShape["user"]>>("AuthUser")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id", { nullable: false, description: "Id of the user" }),
      roles: t.exposeStringList("roles", {
        nullable: { list: true, items: true },
        description: "The roles the user might hold",
      }),
      permissions: t.exposeStringList("permissions", {
        nullable: { list: true, items: true },
        description: "The permissions the user might have been given",
      }),
    }),
  });

const AuthPayloadToken = builder
  .objectRef<AuthPayloadTokenShape>("AuthPayloadToken")
  .implement({
    fields: (t) => ({
      token: t.expose("token", { type: "JWT" }),
      expires: t.exposeString("expires", { nullable: false }),
    }),
  });

const AuthPayloadTokens = builder
  .objectRef<AuthPayloadShape["tokens"]>("AuthPayloadTokens")
  .implement({
    fields: (t) => ({
      access: t.field({ type: AuthPayloadToken, resolve: (p) => p.access }),
      refresh: t.field({ type: AuthPayloadToken, resolve: (p) => p.refresh }),
      preview: t.field({ type: AuthPayloadToken, resolve: (p) => p.preview }),
    }),
  });

export const AuthPayload = builder
  .objectRef<AuthPayloadShape>("AuthPayload")
  .implement({
    fields: (t) => ({
      user: t.field({ type: AuthUser, resolve: (p) => p.user }),
      tokens: t.field({ type: AuthPayloadTokens, resolve: (p) => p.tokens }),
    }),
  });

builder.mutationFields((t) => ({
  // the resolver refuses a failed login itself
  authLogin: t.field({
    type: AuthPayload,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      email: t.arg({ type: "EmailAddress", required: true }),
      password: t.arg.string({ required: true }),
    },
    resolve: async (_root, args, { res }) => {
      try {
        const authPayload = await authLoginUserWithEmailAndPassword(
          args.scope,
          args.email,
          args.password
        );
        logger.debug(
          `authLogin, about toe set new refresh token cookie ${authPayload?.tokens?.refresh?.token}`
        );
        return tokenProcessRefreshToken(res, authPayload);
      } catch (Err) {
        throw apiGraphQLError("Login Failed", "UNAUTHENTICATED");
      }
    },
  }),

  authRefresh: t.field({
    type: AuthPayload,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
    },
    authScopes: (_parent, _args, ctx) => ({
      rule: () => authorizeApiUser(ctx, "canRefreshAccessToken", false, true),
    }),
    resolve: async (_root, args, { res, req }) => {
      // throw apiGraphQLError("Access Denied", "UNAUTHENTICATED"); TODO: REmove
      logger.debug("Auth refresh #1");
      const token = req?.cookies?.refreshToken;

      if (!token) throw apiGraphQLError("Access Denied", "UNAUTHENTICATED");

      logger.debug("Auth refresh #2");
      const authPayload = await authRefresh(args.scope, token);

      logger.debug("Auth refresh #3");
      if (!authPayload || !authPayload?.tokens?.refresh?.token)
        throw apiGraphQLError("Access Denied", "UNAUTHENTICATED");

      logger.debug("Auth refresh #4");
      logger.debug(
        `authRefresh, about toe set new refresh token cookie ${authPayload.tokens.refresh.token}`
      );
      return tokenProcessRefreshToken(res, authPayload);
    },
  }),

  // the resolver refuses a caller who is not the user itself
  authLogout: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      userId: t.arg.int({ required: true }),
    },
    resolve: async (_root, args, { res, req, apiUser, auth }) => {
      // only the user who logs out ends the session, and a refused call
      // leaves the cookie alone
      if (!apiUser || apiUser.id !== args.userId)
        throw apiGraphQLError("Logout Failed (1)", "UNAUTHENTICATED");

      // okay then log the user out: end this session, then clear the cookie
      const result = await authLogout(args.userId, {
        refreshToken: req?.cookies?.refreshToken,
        accessToken:
          auth.bearer.outcome === "accepted" &&
          auth.bearer.tokenType === "access" &&
          auth.bearer.token &&
          auth.bearer.expires
            ? { token: auth.bearer.token, expires: auth.bearer.expires }
            : undefined,
      });

      logger.debug(`authLogout calling tokenClearRefreshToken`);
      tokenClearRefreshToken(res);

      if (!result)
        throw apiGraphQLError("Logout Failed (2)", "UNAUTHENTICATED");

      return { result };
    },
  }),

  authPasswordRequest: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      email: t.arg({ type: "EmailAddress", required: true }),
    },
    resolve: async (_root, args) => {
      const result = await authRequestPasswordResetEmail(
        args.scope as AppScopes,
        args.email
      );

      return { result };
    },
  }),

  authRequestEmailVerificationEmail: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      scope: t.arg.string({ required: true }),
      userId: t.arg.int({ required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () =>
        authorizeApiUser(ctx, "profileUpdate") &&
        isCurrentApiUser(ctx, args.userId),
    }),
    resolve: async (_root, args) => {
      const result = await authRequestEmailVerificationEmail(
        args.scope as AppScopes,
        args.userId
      );

      return { result };
    },
  }),

  authPasswordReset: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      password: t.arg.string({ required: true }),
      token: t.arg.string({ required: true }),
    },
    resolve: async (_root, args, { res }) => {
      const result = await authResetPassword(args.password, args.token);

      logger.debug(`authPasswordReset calling tokenClearRefreshToken`);
      tokenClearRefreshToken(res);

      return { result };
    },
  }),

  authVerifyEmail: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      token: t.arg.string({ required: true }),
    },
    resolve: async (_root, args) => {
      const result = await authVerifyEmail(args.token);

      return { result };
    },
  }),
}));
