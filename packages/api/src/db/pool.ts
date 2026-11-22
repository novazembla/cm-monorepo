import type { PoolConfig } from "pg";

/** node-postgres' own default; Prisma's engine used 2 × physical CPUs + 1. */
export const DEFAULT_POOL_SIZE = 10;
/** Prisma's default for how long a query waits for a free connection. */
export const DEFAULT_POOL_TIMEOUT_SECONDS = 10;

export interface PgPoolSettings {
  pool: PoolConfig;
  /** only set when the URL names a schema other than `public` */
  schema?: string;
}

const positiveInteger = (value: string | null): number | undefined => {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return n > 0 ? n : undefined;
};

/**
 * Turns the database URL into node-postgres settings. The URL parameters that
 * used to steer Prisma's own pool (`connection_limit`, `pool_timeout`, `schema`)
 * keep their meaning; every other parameter stays in the connection string for
 * node-postgres (`sslmode`, `application_name`, …).
 */
export const pgPoolSettings = (
  url: string,
  connectionLimit?: number
): PgPoolSettings => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("DATABASE_URL is missing or not a postgres URL");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:")
    throw new Error("DATABASE_URL is missing or not a postgres URL");

  const params = parsed.searchParams;
  const max =
    connectionLimit ??
    positiveInteger(params.get("connection_limit")) ??
    DEFAULT_POOL_SIZE;

  const timeoutParam = params.get("pool_timeout");
  const timeoutSeconds =
    timeoutParam !== null && /^\d+$/.test(timeoutParam)
      ? Number(timeoutParam)
      : DEFAULT_POOL_TIMEOUT_SECONDS;

  const schema = params.get("schema") ?? undefined;

  params.delete("connection_limit");
  params.delete("pool_timeout");
  params.delete("schema");

  return {
    pool: {
      connectionString: parsed.toString(),
      max,
      connectionTimeoutMillis: timeoutSeconds * 1000,
    },
    ...(schema && schema !== "public" ? { schema } : {}),
  };
};

/**
 * Waiting too long for a free connection is not a Prisma error with the
 * node-postgres adapter: the driver rejects with a plain `Error` and these texts.
 */
export const isConnectionPoolTimeout = (err: unknown): boolean =>
  err instanceof Error &&
  (err.message === "timeout exceeded when trying to connect" ||
    err.message === "Connection terminated due to connection timeout");
