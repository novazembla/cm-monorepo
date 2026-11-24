/**
 * The translation of DATABASE_URL into node-postgres pool settings (pure, no database).
 *
 * Targets:
 * - packages/api/src/db/pool.ts › pgPoolSettings, isConnectionPoolTimeout
 */
import { describe, expect, it } from "vitest";
import { isConnectionPoolTimeout, pgPoolSettings } from "../../../src/db/pool";

const BASE = "postgresql://u:p@127.0.0.1:5432/cm";

describe("pgPoolSettings", () => {
  it("uses pool size 10 and a 10 second timeout without parameters and leaves the string alone", () => {
    const { pool, schema } = pgPoolSettings(BASE);
    expect(pool).toEqual({
      connectionString: BASE,
      max: 10,
      connectionTimeoutMillis: 10_000,
    });
    expect(schema).toBeUndefined();
  });

  it("takes connection_limit from the URL and removes the parameter", () => {
    const { pool } = pgPoolSettings(`${BASE}?connection_limit=5`);
    expect(pool.max).toBe(5);
    expect(pool.connectionString).toBe(BASE);
  });

  it("lets an explicit connection limit beat the URL", () => {
    expect(pgPoolSettings(`${BASE}?connection_limit=5`, 1).pool.max).toBe(1);
  });

  it.each(["abc", "0", "-1"])(
    "falls back to 10 for connection_limit=%s",
    (v) => {
      expect(pgPoolSettings(`${BASE}?connection_limit=${v}`).pool.max).toBe(10);
    }
  );

  it("translates pool_timeout seconds to milliseconds, 0 meaning wait forever", () => {
    expect(
      pgPoolSettings(`${BASE}?pool_timeout=20`).pool.connectionTimeoutMillis
    ).toBe(20_000);
    expect(
      pgPoolSettings(`${BASE}?pool_timeout=0`).pool.connectionTimeoutMillis
    ).toBe(0);
  });

  it("drops schema=public and passes any other schema on", () => {
    const pub = pgPoolSettings(`${BASE}?schema=public`);
    expect(pub.schema).toBeUndefined();
    expect(pub.pool.connectionString).toBe(BASE);
    expect(pgPoolSettings(`${BASE}?schema=cm`).schema).toBe("cm");
  });

  it("keeps every other parameter for node-postgres", () => {
    const { pool } = pgPoolSettings(
      `${BASE}?sslmode=require&application_name=x&connection_limit=3`
    );
    expect(pool.connectionString).toBe(
      `${BASE}?sslmode=require&application_name=x`
    );
  });

  it.each(["", "not a url", "mysql://u:p@127.0.0.1/cm"])(
    "refuses %j",
    (url) => {
      expect(() => pgPoolSettings(url)).toThrow(
        "DATABASE_URL is missing or not a postgres URL"
      );
    }
  );
});

describe("isConnectionPoolTimeout", () => {
  it.each([
    "timeout exceeded when trying to connect",
    "Connection terminated due to connection timeout",
  ])("is true for the node-postgres text %j", (text) => {
    expect(isConnectionPoolTimeout(new Error(text))).toBe(true);
  });

  it("is false for Prisma-like errors, other errors and non-errors", () => {
    expect(
      isConnectionPoolTimeout(
        Object.assign(new Error("Unique constraint"), {
          code: "P2002",
          name: "PrismaClientKnownRequestError",
        })
      )
    ).toBe(false);
    expect(isConnectionPoolTimeout(new Error("boom"))).toBe(false);
    expect(
      isConnectionPoolTimeout("timeout exceeded when trying to connect")
    ).toBe(false);
    expect(isConnectionPoolTimeout(undefined)).toBe(false);
  });
});
