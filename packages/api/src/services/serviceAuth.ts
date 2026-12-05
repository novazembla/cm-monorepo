import httpStatus from "http-status";
import type { User } from "../generated/prisma/client.js";
import type { JwtPayload } from "jsonwebtoken";
import type {
  RoleNames,
  AppScopes,
  AuthenticatedApiUser,
} from "@culturemap/core";
import {
  createAuthenticatedApiUser,
  defineSystemAbility,
} from "@culturemap/core";

import { parseOrReject, passwordRule } from "../dao/allowlist.js";
import type { AuthPayload } from "../types/auth.js";
import { apiGraphQLError } from "../errors/index.js";

import {
  daoUserGetByLogin,
  daoUserGetById,
  daoUserUpdate,
  daoUserGetByEmail,
  daoUserBumpTokenVersion,
} from "../dao/user.js";
import { ApiError, TokenTypes } from "../utils/index.js";
import {
  tokenVerify,
  tokenGenerateResetPasswordToken,
  tokenVerifyInDB,
  tokenGenerateAuthTokens,
  tokenGenerateVerifyEmailToken,
  tokenEndSession,
  tokenEndUserTokens,
  tokenPruneExpired,
  tokenRevokeAccess,
} from "./serviceToken.js";

import { tokenVersionOf } from "../auth/authenticateRequest.js";
import { logger } from "./serviceLogging.js";

import {
  assertMailScope,
  sendResetPasswordEmail,
  sendEmailConfirmationEmail,
} from "./serviceEmail.js";

export const authSendEmailConfirmationEmail = async (
  scope: AppScopes,
  userId: number,
  email: string
) => {
  assertMailScope(scope);

  const emailVerificationToken = await tokenGenerateVerifyEmailToken(
    scope,
    userId
  );

  // the mail is not awaited: the caller does not wait for the mail server, and
  // a failed send is logged by the mail service
  void sendEmailConfirmationEmail(scope, email, emailVerificationToken);
  return true;
};

/** The api user of a verified token payload, or null when the payload lacks a claim. */
export const authApiUserFromPayload = (
  tokenPayload: JwtPayload
): AuthenticatedApiUser | null => {
  if (
    !("user" in tokenPayload) ||
    typeof tokenPayload.user !== "object" ||
    tokenPayload.user === null
  )
    return null;

  if (
    !(
      "id" in tokenPayload.user &&
      "roles" in tokenPayload.user &&
      "permissions" in tokenPayload.user &&
      "scope" in tokenPayload.user
    )
  )
    return null;

  return createAuthenticatedApiUser(
    tokenPayload.user.id,
    tokenPayload.user.role,
    tokenPayload.user.roles,
    tokenPayload.user.permissions,
    tokenPayload.user.scope
  );
};

export const authAuthenticateUserByToken = (
  token: string
): AuthenticatedApiUser | null => {
  try {
    const tokenPayload = tokenVerify(token);

    if (tokenPayload) return authApiUserFromPayload(tokenPayload);
  } catch (err) {
    const { name, message } = err as Error;
    logger.debug(`[auth.authenticateUserByToken]: ${name}: ${message}`);
  }

  return null;
};

export const authLoginUserWithEmailAndPassword = async (
  scope: string,
  email: string,
  password: string
): Promise<AuthPayload> => {
  const user = await daoUserGetByLogin(email, password);

  if (!user) {
    throw apiGraphQLError("Incorrect email or password", "UNAUTHENTICATED");
  }

  if (user.userBanned)
    throw new ApiError(httpStatus.UNAUTHORIZED, "[auth] Access denied");

  // other sessions of the user stay; only what has expired goes
  await tokenPruneExpired(user.id);

  const authPayload: AuthPayload = await tokenGenerateAuthTokens(
    scope,
    {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
    },
    user.role as RoleNames,
    user.tokenVersion
  );

  authPayload.user = user;

  return authPayload;
};

export const authLogout = async (
  userId: number,
  {
    refreshToken,
    accessToken,
  }: {
    refreshToken?: string;
    accessToken?: { token: string; expires: Date };
  } = {}
): Promise<boolean> => {
  // ends the session of the presented refresh cookie, not the user's other sessions
  if (refreshToken) await tokenEndSession(userId, refreshToken);

  // and the access token the call came with
  if (accessToken)
    await tokenRevokeAccess(userId, accessToken.token, accessToken.expires);

  return true;
};

export const authRefresh = async (scope: string, refreshToken: string) => {
  try {
    const tokenPayload = await tokenVerifyInDB(
      refreshToken,
      TokenTypes.REFRESH
    );

    const user: User = await daoUserGetById(
      defineSystemAbility(),
      (tokenPayload as JwtPayload).user.id
    );
    if (!user) {
      throw new ApiError(
        httpStatus.FORBIDDEN,
        "[auth.authRefresh] Please authenticate (1)"
      );
    }

    if (user.userBanned)
      throw new ApiError(httpStatus.FORBIDDEN, "[auth] Access denied");

    // a refresh token issued before the sessions of the user were ended
    if (tokenVersionOf(tokenPayload as JwtPayload) !== user.tokenVersion)
      throw new ApiError(
        httpStatus.FORBIDDEN,
        "[auth.authRefresh] Please authenticate (2)"
      );

    // replaces this session's refresh token only
    await tokenEndSession(user.id, refreshToken);

    return await tokenGenerateAuthTokens(
      scope,
      {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      user.role as RoleNames,
      user.tokenVersion
    );
  } catch (error) {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "[auth.authRefresh] Please authenticate (2)"
    );
  }
};

/**
 * The answer is the same for a registered and an unregistered address, so it
 * does not tell who has an account; the mail goes to the registered address only.
 */
const sendPasswordResetIfRegistered = async (
  scope: AppScopes,
  email: string
): Promise<void> => {
  try {
    const userInDB = await daoUserGetByEmail(email);

    const passwordResetToken = await tokenGenerateResetPasswordToken(
      scope,
      userInDB.email
    );

    // not awaited on purpose: waiting for the mail server would make a
    // registered address answer more slowly than an unknown one
    void sendResetPasswordEmail(scope, email, passwordResetToken);
  } catch (error) {
    // no account for this address: nothing is sent
    if (error instanceof ApiError && error.statusCode === httpStatus.NOT_FOUND)
      return;

    // the caller has had its answer already; a failure is only logged
    logger.warn(error);
  }
};

export const authRequestPasswordResetEmail = async (
  scope: AppScopes,
  email: string
): Promise<boolean> => {
  assertMailScope(scope);

  // The answer must not tell whether the address is registered, not even by
  // how long it takes: the lookup, the token and the mail run after it.
  setImmediate(() => {
    void sendPasswordResetIfRegistered(scope, email);
  });

  return true;
};

export const authRequestEmailVerificationEmail = async (
  scope: AppScopes,
  userId: number
): Promise<boolean> => {
  try {
    const userInDb = await daoUserGetById(defineSystemAbility(), userId);

    if (userInDb)
      return await authSendEmailConfirmationEmail(
        scope,
        userInDb.id,
        userInDb.email
      );

    return false;
  } catch (error) {
    logger.warn(error);
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "[auth.authRequestEmailVerificationEmail] Email verification request failed"
    );
  }
};

export const authResetPassword = async (
  password: string,
  token: string
): Promise<boolean> => {
  // a password that is too short is refused as it is everywhere else, and the token stays usable
  parseOrReject(passwordRule, password, "password");

  try {
    const tokenPayload = await tokenVerifyInDB(
      token,
      TokenTypes.RESET_PASSWORD
    );

    if (
      tokenPayload &&
      "user" in (tokenPayload as JwtPayload) &&
      "id" in (tokenPayload as JwtPayload).user
    ) {
      const user = await daoUserGetById(
        defineSystemAbility(),
        (tokenPayload as JwtPayload).user.id
      );

      await daoUserUpdate(defineSystemAbility(), user.id, { password });

      // the sessions of the user end: tokens issued so far stop counting
      await daoUserBumpTokenVersion(user.id);
      await tokenEndUserTokens(user.id, [
        TokenTypes.RESET_PASSWORD,
        TokenTypes.REFRESH,
      ]);

      return true;
    }

    throw new ApiError(
      httpStatus.UNAUTHORIZED,
      "[auth.authRefresh] Token validation failed"
    );
  } catch (error) {
    logger.warn(error);
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "[auth.authResetPassword] Password reset failed"
    );
  }
};

export const authVerifyEmail = async (token: string) => {
  try {
    const tokenPayload = await tokenVerifyInDB(token, TokenTypes.VERIFY_EMAIL);
    if (
      tokenPayload &&
      "user" in (tokenPayload as JwtPayload) &&
      "id" in (tokenPayload as JwtPayload).user
    ) {
      await tokenEndUserTokens((tokenPayload as JwtPayload).user.id, [
        TokenTypes.VERIFY_EMAIL,
      ]);
      await daoUserUpdate(
        defineSystemAbility(),
        (tokenPayload as JwtPayload).user.id,
        {
          emailVerified: true,
        }
      );

      return true;
    }

    throw new ApiError(
      httpStatus.UNAUTHORIZED,
      "[auth.authVerifyEmail] Token validation failed"
    );
  } catch (error) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Email verification failed");
  }
};

const defaults = {
  authAuthenticateUserByToken,
  authLoginUserWithEmailAndPassword,
  authLogout,
  authRefresh,
  authRequestPasswordResetEmail,
  authRequestEmailVerificationEmail,
  authResetPassword,
  authSendEmailConfirmationEmail,
  authVerifyEmail,
};
export default defaults;
