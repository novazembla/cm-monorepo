import type { Prisma, Token } from "../generated/prisma/client.js";
import { getPrismaClient } from "../db/client.js";

import { TokenTypes } from "../utils/index.js";

const prisma = getPrismaClient();

export const daoTokenDeleteMany = async (
  where: Prisma.TokenWhereInput
): Promise<number> => {
  const { count } = await prisma.token.deleteMany({
    where,
  });
  return count;
};

export const daoTokenQueryFirst = async (
  where: Prisma.TokenWhereInput
): Promise<Token | null> => {
  const token: Token | null = await prisma.token.findFirst({
    where,
  });
  return token;
};

export const daoTokenCreate = async (
  token: string,
  userId: number,
  expires: Date,
  type: string
): Promise<Token> => {
  const tokenInDB = await prisma.token.create({
    data: {
      token,
      userId,
      expires: expires.toISOString(),
      type,
    },
  });

  return tokenInDB;
};

/**
 * What decides whether an access token of this user still counts: the ban flag,
 * the user's token version and whether this very token was revoked (one query).
 * Null when the user does not exist.
 */
export const daoTokenAccessState = async (userId: number, token: string) =>
  prisma.user.findUnique({
    where: { id: userId },
    select: {
      userBanned: true,
      tokenVersion: true,
      tokens: {
        where: { type: TokenTypes.REVOKED_ACCESS, token },
        take: 1,
        select: { id: true },
      },
    },
  });

export const daoTokenFindByUserId = async (
  userId: number
): Promise<Token[]> => {
  const tokens = prisma.token.findMany({
    where: {
      userId,
    },
  });
  return tokens;
};

export const daoTokenGetUserIdByToken = async (
  token: string
): Promise<number | undefined> => {
  const foundToken = await prisma.token.findFirst({
    where: {
      token,
      type: TokenTypes.ACCESS,
    },
  });

  return foundToken ? foundToken.userId : undefined;
};

export const daoTokenDeleteByUserId = async (
  userId: number
): Promise<number> => {
  const count = await daoTokenDeleteMany({ userId });
  return count;
};

export const daoTokenDeleteExpired = async (): Promise<number> => {
  const count = await daoTokenDeleteMany({
    expires: {
      lt: new Date(),
    },
  });
  return count;
};

const d = {
  TokenTypes,
  daoTokenDeleteMany,
  daoTokenQueryFirst,
  daoTokenCreate,
  daoTokenFindByUserId,
  daoTokenDeleteByUserId,
  daoTokenGetUserIdByToken,
};
export default d;
