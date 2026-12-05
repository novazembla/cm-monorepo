import bcrypt from "bcrypt";
import httpStatus from "http-status";
import { type User, Prisma } from "../generated/prisma/client.js";
import {
  caslSubject,
  defineSystemAbility,
  filteredOutputByBlacklist,
} from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import {
  ApiError,
  filteredOutputByBlacklistOrNotFound,
} from "../utils/index.js";
import { authorizationRejected } from "../errors/index.js";
import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiTransactionClient } from "../db/client.js";
import { daoImageSetToDelete } from "./image.js";
import {
  abilityWhere,
  isRecordNotFound,
  isUnrestricted,
  refusedOrMissing,
} from "./ability.js";
import {
  emailRule,
  parseOrReject,
  passwordRule,
  userRoleRule,
} from "./allowlist.js";
import { defineModelDao } from "./model.js";
import type { ModelDeclaration, ModelDelegate } from "./model.js";

export const daoUserFullTextKeys = ["email", "firstName", "lastName"];

const userDeclaration: ModelDeclaration<User> = {
  model: "User",
  prismaModel: "User",
  // the client of this API leaves the password out of every read, which the plain model type does not know
  delegate: (client = getPrismaClient()) =>
    client.user as unknown as ModelDelegate<User>,
  scalarFields: Object.values(Prisma.UserScalarFieldEnum),
  privateKeysScope: "user",
  fullTextKeys: daoUserFullTextKeys,
};

/** query, count, getById, getFirst, create, update and delete of users: every call takes the caller's ability */
export const daoUser = defineModelDao<User>(userDeclaration);

const delegate = () => userDeclaration.delegate();

const privateKeys = () => getApiConfig().db.privateJSONDataKeys.user;

/** a password is stored as a hash, and only when it has the length the forms ask for */
const hashPassword = (password: string) => {
  parseOrReject(passwordRule, password, "password");

  return bcrypt.hash(password, getApiConfig().security.saltRounds);
};

/** the role and the address of an account, when they are given */
const checkAccountInput = (data: { role?: unknown; email?: unknown }) => {
  if (data.role !== undefined) parseOrReject(userRoleRule, data.role, "role");
  if (data.email !== undefined) parseOrReject(emailRule, data.email, "email");
};

/**
 * An address as a Prisma filter that ignores letter case. Prisma turns the
 * insensitive match into ILIKE and does not escape its wildcards, so `%`, `_`
 * and the escape character itself are escaped: only the address matches.
 */
const emailIgnoringCase = (email: string) => ({
  equals: email.replace(/[\\%_]/g, "\\$&"),
  mode: "insensitive" as const,
});

/** an address is taken when any user has it in any letter case */
export const daoUserCheckIsEmailTaken = async (
  email: string,
  id?: number | undefined
): Promise<boolean> => {
  let where: Prisma.UserWhereInput = {
    email: emailIgnoringCase(email),
  };

  if (id && !Number.isNaN(id)) {
    where = {
      ...where,
      id: {
        not: id,
      },
    };
  }

  const count = await delegate().count({
    where,
  });

  return count > 0;
};

/** runs the steps in one database transaction; the transaction's client is passed on */
export const daoUserTransaction = <T>(
  steps: (tx: ApiTransactionClient) => Promise<T>
): Promise<T> => getPrismaClient().$transaction((tx) => steps(tx));

/**
 * The database refuses a second address that differs only in letter case
 * (unique index on the lower-case address): a write that passed the read check
 * at the same time as another is answered like the check answers.
 */
const asEmailTaken = async <T>(write: () => Promise<T>): Promise<T> => {
  try {
    return await write();
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002")
      throw new ApiError(httpStatus.BAD_REQUEST, "Email already taken");
    throw err;
  }
};

/** a new user: the email is free and the password is stored as a hash */
export const daoUserCreate = async (
  ability: AppAbility,
  data: Prisma.UserCreateInput
): Promise<User> => {
  checkAccountInput(data);
  const password = await hashPassword(data.password);

  if (await daoUserCheckIsEmailTaken(data.email)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Email already taken");
  }

  return asEmailTaken(() =>
    daoUser.create(ability, {
      ...data,
      password,
    })
  );
};

/** the first user that matches, or null */
export const daoUserQueryFirst = async (
  ability: AppAbility,
  where: Prisma.UserWhereInput,
  include?: Prisma.UserInclude | undefined
): Promise<User | null> =>
  (await daoUser.query(ability, { where, include, pageSize: 1 }))[0] ?? null;

export const daoUserGetById = (
  ability: AppAbility,
  id: number
): Promise<User> => daoUser.getById(ability, id);

/** the user of an email address, whatever its case; for the sign-in and mail flows */
export const daoUserGetByEmail = async (email: string): Promise<User> => {
  const user: User | null = await delegate().findFirst({
    where: {
      email: emailIgnoringCase(email),
    },
  });

  return filteredOutputByBlacklistOrNotFound(user, privateKeys());
};

/** the user of a matching email and password, or null; the sign-in has no caller yet */
export const daoUserGetByLogin = async (
  email: string,
  password: string
): Promise<User | null> => {
  // the only read that needs the stored hash: the client leaves it out otherwise
  const user: User | null = await delegate().findFirst({
    where: {
      email: emailIgnoringCase(email),
    },
    omit: { password: false },
  });

  if (!user || !(await bcrypt.compare(password, user.password))) return null;

  return filteredOutputByBlacklist(user, privateKeys());
};

/** a new password is stored as a hash */
export const daoUserUpdate = async (
  ability: AppAbility,
  id: number,
  data: Prisma.UserUpdateInput
): Promise<User> => {
  checkAccountInput(data);

  const input =
    data.password !== undefined
      ? { ...data, password: await hashPassword(data.password as string) }
      : data;

  return asEmailTaken(() => daoUser.update(ability, id, input));
};

/** Ends every access and refresh token of the user that was issued before now. */
export const daoUserBumpTokenVersion = async (id: number): Promise<number> => {
  const { tokenVersion } = await delegate().update({
    where: { id },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });

  return tokenVersion;
};

/**
 * The names the author lists of the content forms show. What the caller sees
 * is decided by the rules: staff see every user of the asked roles, a
 * contributor sees only themselves.
 */
export const daoUserQueryAuthors = async (
  ability: AppAbility,
  roles: string[]
): Promise<User[]> => {
  const policy = abilityWhere(ability, "read", "Author");
  if (policy === null) throw authorizationRejected();

  const users: User[] = await delegate().findMany({
    where: isUnrestricted(policy) ? { role: { in: roles } } : policy,
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  return filteredOutputByBlacklist(users, privateKeys());
};

/** lets go of the profile image of a user; the caller needs the right to update that user */
export const daoUserProfileImageDelete = async (
  ability: AppAbility,
  imageId: number,
  userId: number
): Promise<User> => {
  const policy = abilityWhere(ability, "update", "User");
  if (policy === null) throw authorizationRejected();

  const stored = await delegate().findUnique({ where: { id: userId } });
  if (!stored) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  if (!ability.can("update", caslSubject("User", stored)))
    throw authorizationRejected();

  let user: User;
  try {
    user = await delegate().update({
      data: {
        profileImage: {
          disconnect: true,
        },
      },
      where: isUnrestricted(policy)
        ? { id: userId }
        : { id: userId, AND: [policy] },
    });
  } catch (err) {
    if (isRecordNotFound(err)) return refusedOrMissing(delegate(), userId);
    throw err;
  }

  // TODO: take over content to first administrator or deleting user ...
  // letting go of the image is part of the profile action, not a right to delete images
  await daoImageSetToDelete(defineSystemAbility(), imageId);

  return filteredOutputByBlacklistOrNotFound(user, privateKeys());
};

const defaults = {
  daoUser,
  daoUserCreate,
  daoUserQueryFirst,
  daoUserGetById,
  daoUserGetByLogin,
  daoUserGetByEmail,
  daoUserUpdate,
  daoUserBumpTokenVersion,
  daoUserQueryAuthors,
  daoUserProfileImageDelete,
  daoUserCheckIsEmailTaken,
  daoUserTransaction,
};
export default defaults;
