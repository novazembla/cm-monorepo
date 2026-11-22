import Prisma from "@prisma/client";

import { getApiConfig } from "../config";
import { logger } from "../services/serviceLogging";

const apiConfig = getApiConfig();
const { PrismaClient } = Prisma;

/**
 * The client every part of the API uses. The stored password hash is left out
 * of every read, at every depth of `include` and `select`; the few places that
 * compare or set a password ask for it per query with `omit: { password: false }`.
 */
const buildClient = (options: ConstructorParameters<typeof PrismaClient>[0]) =>
  new PrismaClient({ ...options, omit: { user: { password: true } } });

export type ApiPrismaClient = ReturnType<typeof buildClient>;

declare const global: {
  prisma: ApiPrismaClient | undefined;
};

let instance: ApiPrismaClient | undefined;

export interface PrismaClientOptions {
  /** for scripts that run one job at a time on their own client */
  connectionLimit?: number;
  log?: Prisma.Prisma.LogLevel[];
}

export const createPrismaClient = (
  options: PrismaClientOptions = {}
): ApiPrismaClient => {
  const url =
    options.connectionLimit === undefined
      ? `${apiConfig.db.url}`
      : `${apiConfig.db.url}${
          apiConfig.db.url.indexOf("?") > -1 ? "&" : "?"
        }connection_limit=${options.connectionLimit}`;

  return buildClient({
    datasources: {
      db: {
        url,
      },
    },
    log:
      options.log ??
      (apiConfig.env.NODE_ENV === "development"
        ? ["query", "error", "info", "warn"]
        : []),
  });
};

export const setPrismaClient = (pClient: ApiPrismaClient) => {
  if (process.env.NODE_ENV === "production") {
    instance = pClient;
  } else {
    global.prisma = pClient;
  }
};

export const getPrismaClient = (): ApiPrismaClient => {
  if (!instance && !global.prisma)
    logger.info("Creating new prisma client instance");

  instance = instance || global.prisma || createPrismaClient();

  if (process.env.NODE_ENV === "development" && !global.prisma)
    global.prisma = instance;

  return instance;
};

export const prismaDisconnect = async function () {
  if (instance instanceof PrismaClient) await instance.$disconnect();
  instance = undefined;
  global.prisma = undefined;
};

const defaults = {
  prismaDisconnect,
  setPrismaClient,
  getPrismaClient,
};
export default defaults;
