import jwt, { type JwtPayload } from "jsonwebtoken";
import httpStatus from "http-status";
import { addDays, addMinutes } from "date-fns";
import {
  roles,
  type RoleNames,
  type JwtPayloadAuthenticatedApiUser,
  type AuthenticatedApiUser,
} from "@culturemap/core";
import type { Response } from "express";

import { getApiConfig } from "../config/index.js";
import type { AuthPayload, AuthPayloadToken } from "../types/auth.js";
import {
  daoTokenCreate,
  daoTokenDeleteMany,
  daoTokenQueryFirst,
} from "../dao/token.js";
import { daoUserGetByEmail } from "../dao/user.js";

import { ApiError, TokenTypes } from "../utils/index.js";

import { logger } from "./serviceLogging.js";

export const generateToken = (
  scope: string,
  payloadUser: JwtPayloadAuthenticatedApiUser,
  role: RoleNames | null,
  expires: Date,
  type: string,
  secret?: string,
  tokenVersion?: number
) => {
  const apiConfig = getApiConfig();

  let user: JwtPayloadAuthenticatedApiUser = {
    id: payloadUser.id,
    scope,
  };

  if (payloadUser.firstName)
    user = {
      ...user,
      firstName: payloadUser.firstName,
    };

  if (payloadUser.lastName)
    user = {
      ...user,
      lastName: payloadUser.lastName,
    };

  if (role) {
    if (type === "access")
      user = {
        ...user,
        ...{
          role,
          roles: role ? roles.getExtendedRoles(role) : [],
          permissions: role ? roles.getExtendedPermissions(role) : [],
        },
      };

    // the refresh token should only grant the minimal permissions
    if (type === "refresh")
      user = {
        ...user,
        ...{
          roles: ["refresh"],
          permissions: roles.getExtendedPermissions("refresh"),
        },
      };

    if (type === "preview")
      user = {
        ...user,
        ...{
          roles: ["preview"],
          permissions: (role ? roles.getExtendedPermissions(role) : []).filter(
            (p) => p.indexOf("Read") > -1 || p.indexOf("ReadOwn") > -1
          ),
        },
      };
  }

  // expose roles in token TODO: expose roles
  const payload = {
    user,
    iat: Date.now() / 1000,
    exp: expires.getTime() / 1000,
    type,
    // the user's token version when the token was issued
    ...(tokenVersion === undefined ? {} : { tv: tokenVersion }),
  };

  return jwt.sign(payload, secret ?? apiConfig.jwt.secret);
};

export const tokenVerify = (token: string): JwtPayload | null => {
  const apiConfig = getApiConfig();

  try {
    if (!apiConfig.jwt.secret) {
      const msg = "Please configure your JWT Secret";
      logger.info(`Error: ${msg}`);
      throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "(VT 1)");
    }

    const tokenPayload: JwtPayload | string = jwt.verify(
      token,
      apiConfig.jwt.secret ?? "",
      {}
    );

    if (typeof tokenPayload === "object") {
      if (Date.now() >= (tokenPayload.exp ?? 0) * 1000) {
        logger.debug(`Error: Token expired (VT 2)`);
        throw new ApiError(httpStatus.UNAUTHORIZED, "(VT 2)");
      }
    } else {
      return null;
    }
    return tokenPayload;
  } catch (err) {
    throw new ApiError(
      httpStatus.UNAUTHORIZED,
      `Token not authorized (${(err as Error).message})`
    );
  }
};

export const tokenVerifyInDB = async (
  token: string,
  type: string
): Promise<JwtPayload | null> => {
  try {
    const tokenPayload = tokenVerify(token);

    const payloadUserId = (
      tokenPayload as { user?: { id?: number | string } } | null
    )?.user?.id;

    if (!payloadUserId) {
      logger.debug(`Error: Supplied token incomplete (VTDB 1)`);
      throw new ApiError(httpStatus.UNAUTHORIZED, "VTDB 1");
    }

    // this should be dao

    const tokenInDB = await daoTokenQueryFirst({
      token,
      type,
      userId: parseInt(String(payloadUserId), 10),
    });

    if (!tokenInDB) {
      logger.debug({
        token,
        type,
        userId: parseInt(String(payloadUserId), 10),
      });
      logger.debug(`Error: Token not found (VTDB 2)`);
      throw new ApiError(httpStatus.UNAUTHORIZED, "VTDB 2");
    }

    return tokenPayload;
  } catch (err) {
    const { message } = err as Error;
    logger.debug(`Token not authorized (${message})`);
    throw new ApiError(
      httpStatus.UNAUTHORIZED,
      `Token not authorized (${message})`
    );
  }
};

export const tokenGenerateAuthTokens = async (
  scope: string,
  user: JwtPayloadAuthenticatedApiUser,
  role: RoleNames,
  tokenVersion: number = 0
): Promise<AuthPayload> => {
  const apiConfig = getApiConfig();

  const accessTokenExpires = addMinutes(
    new Date(),
    apiConfig.jwt.expiration.access
  );

  const previewTokenExpires = addMinutes(
    new Date(),
    apiConfig.jwt.expiration.preview
  );

  const accessToken = generateToken(
    scope,
    user,
    role,
    accessTokenExpires,
    TokenTypes.ACCESS,
    undefined,
    tokenVersion
  );

  const previewToken = generateToken(
    scope,
    user,
    role,
    previewTokenExpires,
    TokenTypes.PREVIEW,
    undefined,
    tokenVersion
  );

  const refreshTokenExpires = addDays(
    new Date(),
    apiConfig.jwt.expiration.refresh
  );

  const refreshToken = generateToken(
    scope,
    {
      id: user.id,
    },
    role,
    refreshTokenExpires,
    TokenTypes.REFRESH,
    undefined,
    tokenVersion
  );

  await daoTokenCreate(
    refreshToken,
    user.id,
    refreshTokenExpires,
    TokenTypes.REFRESH
  );

  const authPayload: AuthPayload = {
    user: undefined,
    tokens: {
      access: {
        token: accessToken,
        expires: accessTokenExpires.toISOString(),
      },
      refresh: {
        token: refreshToken,
        expires: refreshTokenExpires.toISOString(),
      },
      preview: {
        token: previewToken,
        expires: previewTokenExpires.toISOString(),
      },
    },
  };
  return authPayload;
};

/**
 * A fresh preview token of an accepted caller: read permissions only, the
 * lifetime of the preview token of a login. Nothing is stored. The token
 * version must be the one of the caller's access token, or the preview reads
 * count the token as revoked.
 */
export const tokenGeneratePreviewToken = (
  apiUser: AuthenticatedApiUser,
  tokenVersion: number
): { token: string; expires: Date } => {
  const expires = addMinutes(new Date(), getApiConfig().jwt.expiration.preview);
  const token = generateToken(
    apiUser.scope,
    { id: apiUser.id },
    apiUser.role,
    expires,
    TokenTypes.PREVIEW,
    undefined,
    tokenVersion
  );
  return { token, expires };
};

export const tokenGenerateResetPasswordToken = async (
  scope: string,
  email: string
) => {
  const apiConfig = getApiConfig();

  const user = await daoUserGetByEmail(email);
  if (!user) {
    throw new ApiError(httpStatus.NOT_FOUND, "Email not found");
  }
  const expires = addMinutes(
    new Date(),
    apiConfig.jwt.expiration.passwordReset
  );

  const resetPasswordToken = generateToken(
    scope,
    {
      id: user.id,
    },
    "api",
    expires,
    TokenTypes.RESET_PASSWORD
  );
  await daoTokenCreate(
    resetPasswordToken,
    user.id,
    expires,
    TokenTypes.RESET_PASSWORD
  );
  return resetPasswordToken;
};

export const tokenGenerateVerifyEmailToken = async (
  scope: string,
  userId: number
) => {
  const apiConfig = getApiConfig();

  const expires = addDays(
    new Date(),
    apiConfig.jwt.expiration.emailConfirmation
  );
  const verifyEmailToken = generateToken(
    scope,
    {
      id: userId,
    },
    "api",
    expires,
    TokenTypes.VERIFY_EMAIL
  );
  await daoTokenCreate(
    verifyEmailToken,
    userId,
    expires,
    TokenTypes.VERIFY_EMAIL
  );
  return verifyEmailToken;
};

/** Ends all tokens of the given types of a user (awaited by every caller). */
export const tokenEndUserTokens = (
  userId: number,
  types: TokenTypes[]
): Promise<number> =>
  daoTokenDeleteMany({
    userId,
    type: { in: types },
  });

/** Ends one session: the refresh token row of the presented cookie only. */
export const tokenEndSession = (
  userId: number,
  refreshToken: string
): Promise<number> =>
  daoTokenDeleteMany({
    userId,
    type: TokenTypes.REFRESH,
    token: refreshToken,
  });

/** Ends one access token before it expires (logout). */
export const tokenRevokeAccess = (
  userId: number,
  token: string,
  expires: Date
) => daoTokenCreate(token, userId, expires, TokenTypes.REVOKED_ACCESS);

/** Removes the expired refresh and revoked-access rows of a user. */
export const tokenPruneExpired = (userId: number): Promise<number> =>
  daoTokenDeleteMany({
    userId,
    type: { in: [TokenTypes.REFRESH, TokenTypes.REVOKED_ACCESS] },
    expires: { lt: new Date() },
  });

export const tokenProcessRefreshToken = (
  res: Response,
  authPayload: AuthPayload
): AuthPayload => {
  const apiConfig = getApiConfig();

  const secureCookie = apiConfig.baseUrl.api.indexOf("localhost") === -1;

  // the payload of a login or a refresh always carries the refresh token
  const refresh = authPayload.tokens.refresh as AuthPayloadToken;

  res.cookie("refreshToken", refresh.token, {
    sameSite: secureCookie ? "none" : "lax",
    secure: secureCookie ?? undefined,
    httpOnly: true,
    maxAge: new Date(refresh.expires).getTime() - Date.now(),
  });

  refresh.token = "content is hidden ;-P";

  return authPayload;
};

export const tokenClearRefreshToken = (res: Response): void => {
  const apiConfig = getApiConfig();

  const secureCookie = apiConfig.baseUrl.api.indexOf("localhost") === -1;
  res.cookie("refreshToken", "", {
    sameSite: secureCookie ? "none" : "lax",
    secure: secureCookie ?? undefined,
    httpOnly: true,
    maxAge: 0,
  });
};

const defaults = {
  generateToken,
  tokenVerify,
  tokenVerifyInDB,
  tokenGenerateAuthTokens,
  tokenGenerateResetPasswordToken,
  tokenGenerateVerifyEmailToken,
  tokenProcessRefreshToken,
};
export default defaults;
