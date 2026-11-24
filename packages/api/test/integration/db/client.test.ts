/**
 * The API's database client: closing it, and the pool limit and timeout reaching the driver.
 *
 * Targets:
 * - packages/api/src/db/client.ts › prismaDisconnect
 * - packages/api/src/db/pool.ts › pgPoolSettings, isConnectionPoolTimeout
 */
import { describe, expect, it, vi } from "vitest";
import * as Prisma from "../../../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { testDbUrl } from "../../support/db";
import { apiModule, apiPrisma } from "../../support/interleave";
import { isConnectionPoolTimeout, pgPoolSettings } from "../../../src/db/pool";

describe("db client", () => {
  it("prismaDisconnect closes the shared client's connections", async () => {
    const client = await apiPrisma();
    await client.user.count();
    const spy = vi.spyOn(client, "$disconnect");
    await (
      await apiModule<typeof import("../../../src/db/client")>("db/client")
    ).prismaDisconnect();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("the translated pool limit and timeout reach the driver", async () => {
    const client = new Prisma.PrismaClient({
      adapter: new PrismaPg(
        pgPoolSettings(`${testDbUrl()}?connection_limit=1&pool_timeout=1`).pool
      ),
    });
    try {
      await client.$transaction(async (tx) => {
        await tx.user.count();
        await expect(client.user.count()).rejects.toSatisfy(
          isConnectionPoolTimeout
        );
      });
    } finally {
      await client.$disconnect();
    }
  });
});
