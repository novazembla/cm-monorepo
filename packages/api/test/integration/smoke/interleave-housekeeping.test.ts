/**
 * Round-two WP0 smoke for seam N2 (cronDbHouseKeepingRun) and the interleaving helper on
 * the housekeeping call site: one run that starts an import run. `child_process` is
 * mocked for the whole file: the cron would otherwise really spawn
 * `node packages/api/dist/scripts/*.js` detached. The test only shows that the run can be
 * held on its `prisma.dataImport.findFirst` and that it then spawns; it asserts nothing
 * about the missing run lock.
 */
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { getFactories } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { apiModule, apiPrisma, holdCall } from "../../support/interleave";

const spawned = vi.hoisted(() => [] as { cmd: string; args: string[] }[]);

const fakeSpawn = (cmd: string, args: string[]) => {
  spawned.push({ cmd, args });
  const child = new EventEmitter() as EventEmitter & {
    unref: () => void;
    pid: number;
  };
  child.unref = () => undefined;
  child.pid = 0;
  return child;
};

vi.mock("child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));
vi.mock("node:child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));

describe("R2 WP0 smoke: N2 housekeeping run + D4 call site", () => {
  it("cronDbHouseKeepingRun runs once without the 30 s delay and spawns the import script (mocked)", async () => {
    const imp = await getFactories().dataImport({
      type: "event",
      status: DataImportStatus.PROCESS,
    });
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronDbHouseKeeping")
    >("cron-jobs/cronDbHouseKeeping");
    const prisma = await apiPrisma();
    const hold = holdCall(prisma.dataImport, "findFirst");
    spawned.length = 0;

    const run = cron.cronDbHouseKeepingRun();
    await hold.reached;
    expect(spawned).toHaveLength(0); // held before the spawn
    hold.release();
    await run;

    expect(spawned).toHaveLength(1);
    expect(spawned[0].cmd).toBe("node");
    expect(spawned[0].args[0]).toMatch(
      /dist\/scripts\/processEventDataImportFile\.js$/
    );
    expect(spawned[0].args[1]).toBe(`--importId=${imp.id}`);
  }, 20_000);
});
