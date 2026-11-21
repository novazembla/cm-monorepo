/**
 * Dev seed `src/db/seed/init.dev.ts` (run by hand: `npm run package:api:db:seed:dev:init`),
 * called through `runScript("init.dev")` against the test DB, which already holds the baseline
 * (modules, users, the `taxMapping` setting): a seeded database.
 * "run() rejects" stands for "the CLI exits non-zero" (the CLI exits 1 only when run() rejects).
 */
import { describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { runScript } from "../../support/scripts";

const seed = () =>
  runScript("init.dev").then(
    () => "completed",
    (e: any) => `rejected: ${String(e?.message ?? e).split("\n").filter(Boolean).pop()}`
  );

describe("dev seed init.dev", () => {
  it("two runs on a seeded database both complete and leave one taxMapping setting", async () => {
    const first = await seed();
    const second = await seed();
    const taxMappings = await testDb().setting.count({ where: { key: "taxMapping" } });
    expect({ first, second, taxMappings }).toEqual({ first: "completed", second: "completed", taxMappings: 1 });
  }, 60_000);
});
