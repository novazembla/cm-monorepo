/// <reference path="../../types/nexus-typegen.ts" />

import { objectType, extendType, nonNull, intArg, stringArg, arg } from "nexus";
import { apiGraphQLError } from "../../errors";
import { AppScopes } from "@culturemap/core";

import {
  authLoginUserWithEmailAndPassword,
  authLogout,
  authRefresh,
  authRequestPasswordResetEmail,
  authResetPassword,
  authRequestEmailVerificationEmail,
  authVerifyEmail,
} from "../../services/serviceAuth";
import {
  tokenProcessRefreshToken,
  tokenClearRefreshToken,
} from "../../services/serviceToken";
import { authorizeApiUser, isCurrentApiUser } from "../helpers";
import { BooleanResult, GQLEmailAddress } from "./nexusTypesShared";

import { logger } from "../../services/serviceLogging";

export const AuthUser = objectType({
  name: "AuthUser",
  definition(t) {
    t.nonNull.int("id", { description: "Id of the user" });
    t.list.string("roles", { description: "The roles the user might hold" });
    t.list.string("permissions", {
      description: "The permissions the user might have been given",
    });
  },
});

export const AuthPayloadToken = objectType({
  name: "AuthPayloadToken",
  definition(t) {
    t.jwt("token");
    t.nonNull.string("expires");
  },
});

export const AuthPayloadTokens = objectType({
  name: "AuthPayloadTokens",
  definition(t) {
    t.field("access", {
      type: AuthPayloadToken,
    });
    t.field("refresh", {
      type: AuthPayloadToken,
    });
    t.field("preview", {
      type: AuthPayloadToken,
    });
  },
});

export const AuthPayload = objectType({
  name: "AuthPayload",
  definition(t) {
    t.field("user", {
      type: AuthUser,
    });
    t.field("tokens", {
      type: AuthPayloadTokens,
    });
  },
});

export const AuthMutations = extendType({
  type: "Mutation",

  definition(t) {
    t.nonNull.field("authLogin", {
      type: "AuthPayload",
      args: {
        scope: nonNull(stringArg()),
        email: nonNull(
          arg({
            type: GQLEmailAddress,
          })
        ),
        password: nonNull(stringArg()),
      },
      async resolve(...[, args, { res }]) {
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
    });

    t.nonNull.field("authRefresh", {
      type: "AuthPayload",

      args: {
        scope: nonNull(stringArg()),
      },

      authorize: (...[, , ctx]) =>
        authorizeApiUser(ctx, "canRefreshAccessToken", false, true),

      async resolve(...[, args, { res, req }]) {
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
    });

    t.nonNull.field("authLogout", {
      type: BooleanResult,
      args: {
        userId: nonNull(intArg()),
      },

      async resolve(...[, args, { res, req, apiUser, auth }]) {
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
    });

    t.nonNull.field("authPasswordRequest", {
      type: BooleanResult,
      args: {
        scope: nonNull(stringArg()),
        email: nonNull(
          arg({
            type: GQLEmailAddress,
          })
        ),
      },

      async resolve(...[, args]) {
        const result = await authRequestPasswordResetEmail(
          args.scope as AppScopes,
          args.email
        );

        return { result };
      },
    });

    t.nonNull.field("authRequestEmailVerificationEmail", {
      type: BooleanResult,
      args: {
        scope: nonNull(stringArg()),
        userId: nonNull(intArg()),
      },

      authorize: (...[, args, ctx]) =>
        authorizeApiUser(ctx, "profileUpdate") &&
        isCurrentApiUser(ctx, args.userId),

      async resolve(...[, args]) {
        const result = await authRequestEmailVerificationEmail(
          args.scope as AppScopes,
          args.userId
        );

        return { result };
      },
    });

    t.nonNull.field("authPasswordReset", {
      type: BooleanResult,
      args: {
        password: nonNull(stringArg()),
        token: nonNull(stringArg()),
      },

      async resolve(...[, args, { res }]) {
        const result = await authResetPassword(args.password, args.token);

        logger.debug(`authPasswordReset calling tokenClearRefreshToken`);
        tokenClearRefreshToken(res);

        return { result };
      },
    });

    t.nonNull.field("authVerifyEmail", {
      type: BooleanResult,
      args: {
        token: nonNull(stringArg()),
      },

      async resolve(...[, args]) {
        const result = await authVerifyEmail(args.token);

        return { result };
      },
    });
  },
});
