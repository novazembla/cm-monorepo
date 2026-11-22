import Prisma from "@prisma/client";

import { getApiConfig } from "../config";
import { logger } from "../services/serviceLogging";

const apiConfig = getApiConfig();
const { PrismaClient } = Prisma;

declare const global: {
  prisma: Prisma.PrismaClient | undefined;
};

let instance: Prisma.PrismaClient | undefined;

export interface PrismaClientOptions {
  /** for scripts that run one job at a time on their own client */
  connectionLimit?: number;
  log?: Prisma.Prisma.LogLevel[];
}

export const createPrismaClient = (
  options: PrismaClientOptions = {}
): Prisma.PrismaClient => {
  const url =
    options.connectionLimit === undefined
      ? `${apiConfig.db.url}`
      : `${apiConfig.db.url}${
          apiConfig.db.url.indexOf("?") > -1 ? "&" : "?"
        }connection_limit=${options.connectionLimit}`;

  return new PrismaClient({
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

export const setPrismaClient = (pClient: Prisma.PrismaClient) => {
  if (process.env.NODE_ENV === "production") {
    instance = pClient;
  } else {
    global.prisma = pClient;
  }
};

export const getPrismaClient = (): Prisma.PrismaClient => {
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
