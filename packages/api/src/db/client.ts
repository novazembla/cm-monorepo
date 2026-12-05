import * as Prisma from "../generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import type { ITXClientDenyList } from "@prisma/client/runtime/client";

import { getApiConfig } from "../config/index.js";
import { logger } from "../services/serviceLogging.js";
import { pgPoolSettings } from "./pool.js";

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

/**
 * The client inside `$transaction(async (tx) => ...)`. `Prisma.TransactionClient`
 * does not fit: it does not know the omitted password column of this client.
 */
export type ApiTransactionClient = Omit<ApiPrismaClient, ITXClientDenyList>;

/** Either the client or the one of a transaction: what a DAO or service takes to run in either. */
export type ApiDbClient = ApiPrismaClient | ApiTransactionClient;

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
  const { pool, schema } = pgPoolSettings(
    apiConfig.db.url,
    options.connectionLimit
  );

  return buildClient({
    adapter: new PrismaPg(pool, {
      ...(schema ? { schema } : {}),
      // an idle connection dropped by the server (restart, network) must not crash the process
      onPoolError: (err) => logger.warn(`Database pool: ${err.message}`),
    }),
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

export const prismaDisconnect = async () => {
  const client = instance ?? global.prisma;
  instance = undefined;
  global.prisma = undefined;
  if (client) await client.$disconnect();
};

const defaults = {
  prismaDisconnect,
  setPrismaClient,
  getPrismaClient,
};
export default defaults;
