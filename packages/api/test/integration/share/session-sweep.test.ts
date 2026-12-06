/**
 * The housekeeping run removes share sessions that are over: a session whose own time has passed,
 * and the sessions of a link that is revoked or expired. Sessions of an open link stay.
 *
 * Targets:
 * - packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun
 * - packages/api/src/dao/shareLink.ts › daoShareSessionsSweep
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { createShareLink, shareLogin } from "../../support/share";

const housekeeping = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbHouseKeeping")>(
      "cron-jobs/cronDbHouseKeeping"
    )
  ).cronDbHouseKeepingRun();

describe("share sessions in the housekeeping run", () => {
  it("removes sessions that expired, and those of revoked or expired links, and keeps the others", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });
    const open = await createShareLink("Location", loc.id);
    const old = await createShareLink("Location", loc.id);
    const revoked = await createShareLink("Location", loc.id);
    const lapsed = await createShareLink("Location", loc.id);

    const kept = await shareLogin(api, open.token);
    const outdated = await shareLogin(api, old.token);
    const ofRevoked = await shareLogin(api, revoked.token);
    const ofLapsed = await shareLogin(api, lapsed.token);

    await testDb().shareSession.update({
      where: { id: outdated.sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await testDb().shareLink.update({
      where: { id: revoked.id },
      data: { revokedAt: new Date() },
    });
    await testDb().shareLink.update({
      where: { id: lapsed.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await housekeeping();

    const left = (
      await testDb().shareSession.findMany({ select: { id: true } })
    ).map((s) => s.id);
    expect(left).toContain(kept.sessionId);
    for (const gone of [outdated, ofRevoked, ofLapsed])
      expect(left).not.toContain(gone.sessionId);
  });
});
