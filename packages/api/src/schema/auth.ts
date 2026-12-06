import type { AppScopes } from "@culturemap/core";

import httpStatus from "http-status";

import { getPreviewKey } from "../config/index.js";
import type { ResolverContext } from "./context.js";

import { apiGraphQLError, authorizationRejected } from "../errors/index.js";
import {
  authLoginUserWithEmailAndPassword,
  authLogout,
  authRefresh,
  authRequestPasswordResetEmail,
  authResetPassword,
  authRequestEmailVerificationEmail,
  authVerifyEmail,
} from "../services/serviceAuth.js";
import {
  tokenGeneratePreviewToken,
  tokenProcessRefreshToken,
  tokenClearRefreshToken,
} from "../services/serviceToken.js";
import { authorizeApiUser, isCurrentApiUser } from "./helpers/index.js";
import {
  PREVIEW_TICKET_SECONDS,
  isPreviewPath,
  sealPreviewTicket,
} from "../services/servicePreviewTicket.js";
import {
  shareTokenGenerate,
  type ShareClaims,
} from "../services/serviceShareLink.js";
import { ApiError, TokenTypes } from "../utils/index.js";
import { logger } from "../services/serviceLogging.js";
import type {
  AuthPayload as AuthPayloadShape,
  AuthPayloadToken as AuthPayloadTokenShape,
} from "../types/auth.js";

import { builder } from "./builder.js";
import { BooleanResult } from "./shared.js";

const AuthUser = builder
  .objectRef<NonNullable<AuthPayloadShape["user"]>>("AuthUser")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id", { nullable: false, description: "Id of the user" }),
    }),
  });

export const AuthPayloadToken = builder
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

const PreviewTicket = builder
  .objectRef<{ ticket: string; expires: Date }>("PreviewTicket")
  .implement({
    fields: (t) => ({
      ticket: t.exposeString("ticket", { nullable: false }),
      expires: t.field({
        type: "DateTime",
        nullable: false,
        resolve: (p) => p.expires,
      }),
    }),
  });

/**
 * Only a contributor, editor or administrator with an accepted access token
 * gets a ticket. Role user holds the preview permission but is refused.
 */
const mayAskForPreviewTicket = (ctx: ResolverContext): boolean => {
  authorizeApiUser(ctx, "canPreview");
  // the holder of an edit link asks for a ticket that shows the shared record
  if (ctx.auth.share) return true;
  if (!ctx.apiUser?.has("contributor")) throw authorizationRejected();
  return true;
};

/** The version of the caller's access token, so the new preview token is not counted as revoked. */
const previewTokenFor = (ctx: ResolverContext) => {
  const { share } = ctx.auth;
  if (share) {
    const claims: ShareClaims = {
      linkId: share.linkId,
      sessionId: share.sessionId,
      subject: share.grant.subject,
      recordId: share.grant.recordId,
    };
    return shareTokenGenerate(TokenTypes.PREVIEW, claims, share.linkExpiresAt);
  }

  const apiUser = ctx.apiUser;
  if (!apiUser) throw authorizationRejected();
  return tokenGeneratePreviewToken(apiUser, ctx.auth.bearer.tokenVersion ?? 0);
};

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
        // biome-ignore lint/plugin/returnAwait: tokenProcessRefreshToken is synchronous, so there is no rejection to catch here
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
      logger.debug("Auth refresh #1");
      const token = req?.cookies?.refreshToken;

      logger.debug("Auth refresh #2");
      const authPayload = await authRefresh(args.scope, token);

      logger.debug("Auth refresh #3");
      if (!authPayload?.tokens?.refresh?.token)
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
    resolve: async (_root, args, { res, req, apiUser, auth, tokenInfo }) => {
      // only the user who logs out ends the session, and a refused call
      // leaves the cookie alone
      if (!apiUser || apiUser.id !== args.userId) {
        // a caller with a valid login who is refused is "forbidden"; the
        // admin app starts a token refresh on "unauthenticated"
        if (apiUser && tokenInfo.validAccessTokenProvided)
          throw authorizationRejected();
        throw apiGraphQLError("Logout Failed (1)", "UNAUTHENTICATED");
      }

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

  previewTicket: t.field({
    type: PreviewTicket,
    nullable: false,
    args: {
      path: t.arg.string({ required: true }),
    },
    authScopes: (_parent, _args, ctx) => ({
      rule: () => mayAskForPreviewTicket(ctx),
    }),
    resolve: (_root, args, ctx) => {
      if (!isPreviewPath(args.path))
        throw new ApiError(
          httpStatus.UNPROCESSABLE_ENTITY,
          "Invalid preview path"
        );

      const { token } = previewTokenFor(ctx);
      const exp = Math.floor(Date.now() / 1000) + PREVIEW_TICKET_SECONDS;
      const ticket = sealPreviewTicket(
        { token, path: args.path, exp },
        getPreviewKey()
      );
      return { ticket, expires: new Date(exp * 1000) };
    },
  }),
}));
