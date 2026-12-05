import type { User, Prisma } from "../generated/prisma/client.js";
import httpStatus from "http-status";
import { defineSystemAbility } from "@culturemap/core";
import type { AppAbility, AppScopes, RoleNames } from "@culturemap/core";

import {
  daoUser,
  daoUserCreate,
  daoUserUpdate,
  daoUserBumpTokenVersion,
  daoUserGetById,
  daoUserCheckIsEmailTaken,
  daoUserQueryFirst,
  daoUserTransaction,
  daoLocationChangeOwner,
  daoEventChangeOwner,
  daoTourChangeOwner,
  daoTourStopChangeOwner,
  daoPageChangeOwner,
  daoImageChangeOwner,
  daoDataImportChangeOwner,
  daoDataExportChangeOwner,
  daoFileChangeOwner,
} from "../dao/index.js";

import type { AuthPayload } from "../types/auth.js";

import { tokenGenerateAuthTokens, tokenEndUserTokens } from "./serviceToken.js";
import { authSendEmailConfirmationEmail } from "./serviceAuth.js";
import { assertMailScope } from "./serviceEmail.js";
import { ApiError, TokenTypes } from "../utils/index.js";
import { getApiConfig } from "../config/index.js";

export const userRegister = async (
  scope: AppScopes,
  data: Prisma.UserCreateInput
): Promise<AuthPayload> => {
  const apiConfig = getApiConfig();

  if (!apiConfig.enablePublicRegistration)
    throw new ApiError(httpStatus.FORBIDDEN, "Access denied");

  assertMailScope(scope);

  if (!data.acceptedTerms)
    throw new ApiError(
      httpStatus.UNPROCESSABLE_ENTITY,
      "Please accept our terms and conditions"
    );

  // a visitor who signs up is not logged in: the registration is its own right
  const user: User = await daoUserCreate(defineSystemAbility(), data);

  if (user) {
    await authSendEmailConfirmationEmail(scope, user.id, user.email);

    const authPayload: AuthPayload = await tokenGenerateAuthTokens(
      scope,
      {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      user.role as RoleNames
    );

    authPayload.user = user;

    return authPayload;
  }

  throw new ApiError(
    httpStatus.INTERNAL_SERVER_ERROR,
    "New user could not be created"
  );
};

export const userCreate = async (
  ability: AppAbility,
  scope: AppScopes,
  data: Prisma.UserCreateInput
): Promise<User> => {
  assertMailScope(scope);

  if (!data.acceptedTerms)
    throw new ApiError(
      httpStatus.UNPROCESSABLE_ENTITY,
      "Please accept our terms and conditions"
    );

  const user: User = await daoUserCreate(ability, data);

  if (user) await authSendEmailConfirmationEmail(scope, user.id, user.email);

  return user;
};

export const userUpdate = async (
  ability: AppAbility,
  scope: string,
  id: number,
  data: Prisma.UserUpdateInput
): Promise<User> => {
  // only to compare the email: the update below checks the caller's rights
  const userInDb = await daoUserGetById(defineSystemAbility(), id);

  let newEmailAddress = false;
  let dbData = data;

  if (
    data.email &&
    (data.email as string).toLowerCase() !== userInDb.email.toLowerCase()
  ) {
    assertMailScope(scope);
    newEmailAddress = true;
    dbData = {
      ...dbData,
      emailVerified: false,
    };
    if (await daoUserCheckIsEmailTaken(data.email as string, id))
      throw new ApiError(httpStatus.BAD_REQUEST, "Email already taken");
  }

  const user: User = await daoUserUpdate(ability, id, dbData);

  // a banned user loses every token, a new password ends the sessions:
  // tokens issued so far stop counting, then the stored ones go
  if (user.userBanned) {
    await daoUserBumpTokenVersion(id);
    await tokenEndUserTokens(id, Object.values(TokenTypes));
  } else if (data.password) {
    await daoUserBumpTokenVersion(id);
    await tokenEndUserTokens(id, [
      TokenTypes.RESET_PASSWORD,
      TokenTypes.REFRESH,
    ]);
  }

  if (newEmailAddress)
    await authSendEmailConfirmationEmail(
      scope as AppScopes,
      user.id,
      user.email
    );

  return user;
};

export const userRead = async (
  ability: AppAbility,
  id: number
): Promise<User> => {
  if (Number.isNaN(id))
    throw new ApiError(httpStatus.UNPROCESSABLE_ENTITY, "Invalid input data");

  return daoUserGetById(ability, id);
};

export const userDelete = async (
  ability: AppAbility,
  _scope: string,
  userId: number,
  apiUserId?: number
): Promise<User> => {
  if (Number.isNaN(userId))
    throw new ApiError(httpStatus.UNPROCESSABLE_ENTITY, "Invalid input data");

  // the user who is deleted cannot take over the content: it would go with them
  const contentOwner = await daoUserQueryFirst(defineSystemAbility(), {
    ownsContentOnDelete: true,
    id: { not: userId },
  });

  let contentOwnerId = null;
  if (contentOwner) {
    contentOwnerId = contentOwner?.id;
  }

  if (!contentOwnerId && apiUserId && apiUserId !== userId)
    contentOwnerId = apiUserId;

  if (!contentOwnerId)
    throw new ApiError(
      httpStatus.UNPROCESSABLE_ENTITY,
      "Could not find content takover user"
    );

  const system = defineSystemAbility();

  // the content changes owner and the user goes in one step: a failure leaves
  // everything with its old owner. The user's tokens go with the user.
  return daoUserTransaction(async (tx) => {
    await daoLocationChangeOwner(system, userId, contentOwnerId, tx);
    await daoEventChangeOwner(system, userId, contentOwnerId, tx);
    await daoTourChangeOwner(system, userId, contentOwnerId, tx);
    await daoTourStopChangeOwner(system, userId, contentOwnerId, tx);
    await daoPageChangeOwner(system, userId, contentOwnerId, tx);
    await daoImageChangeOwner(system, userId, contentOwnerId, tx);
    await daoDataImportChangeOwner(system, userId, contentOwnerId, tx);
    await daoDataExportChangeOwner(system, userId, contentOwnerId, tx);
    await daoFileChangeOwner(system, userId, contentOwnerId, tx);

    return daoUser.delete(ability, userId, tx);
  });
};

export const userProfileUpdate = async (
  ability: AppAbility,
  scope: string,
  id: number,
  data: Prisma.UserUpdateInput
): Promise<User> => userUpdate(ability, scope, id, data);

export const userProfilePasswordUpdate = async (
  ability: AppAbility,
  scope: string,
  id: number,
  password: string
): Promise<User> => {
  // userUpdate ends the user's sessions when a password is set
  return userUpdate(ability, scope, id, { password });
};

const defaults = {
  userCreate,
  userUpdate,
  userRead,
  userRegister,
  userProfileUpdate,
  userProfilePasswordUpdate,
};
export default defaults;
