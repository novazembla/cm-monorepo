/**
 * The export scripts save their progress while they run, not only at the start and the
 * end: the stored log shows how far a run got, and every save moves `updatedAt`, which
 * the housekeeping run uses to spot a run that died (no progress for 30 minutes).
 *
 * The writes are watched at the database level (`export-audit.ts`).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getFactories } from "../../support/db";
import {
  exportWrites,
  installExportAudit,
  removeExportAudit,
  resetExportAudit,
} from "./export-audit";
import type { ExportWrite } from "./export-audit";
import { DataExportStatus } from "../../support/factories";
import {
  clearExportsDir as clearLocationExports,
  createLocationExport,
  runLocationExport,
  locationTaxonomies,
} from "../location-export/helpers";
import {
  clearExportsDir as clearEventExports,
  createExport,
  runExport,
} from "../xlsx-export/helpers";

beforeAll(() => installExportAudit());
afterAll(() => removeExportAudit());

beforeEach(async () => {
  await resetExportAudit();
  clearLocationExports();
  clearEventExports();
});

const writes = exportWrites;

/** the run's writes while it was PROCESSING, after the first one ("starting") */
const progressWrites = (all: ExportWrite[]) =>
  all.filter((w) => w.status === DataExportStatus.PROCESSING).slice(1);

describe("export runs save their progress", () => {
  it("the location export saves its progress while PROCESSING (before and after loading the data)", async () => {
    await locationTaxonomies();
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.location();
    const id = await createLocationExport({ as: "editor" });

    expect(await runLocationExport(id)).toBeNull();

    const all = await writes(id);
    expect(all.at(-1)?.status, "the run finished").toBe(
      DataExportStatus.PROCESSED
    );
    const progress = progressWrites(all);
    expect(
      progress.length,
      "progress saved while PROCESSING"
    ).toBeGreaterThanOrEqual(2);
    expect(progress.some((w) => w.log.some((l) => /3 items/.test(l)))).toBe(
      true
    );
  });

  it("the event export saves its progress while PROCESSING (before and after loading the data)", async () => {
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.event();
    const id = await createExport({ as: "editor" });

    expect(await runExport(id)).toBeNull();

    const all = await writes(id);
    expect(all.at(-1)?.status, "the run finished").toBe(
      DataExportStatus.PROCESSED
    );
    const progress = progressWrites(all);
    expect(
      progress.length,
      "progress saved while PROCESSING"
    ).toBeGreaterThanOrEqual(2);
    expect(progress.some((w) => w.log.some((l) => /3 items/.test(l)))).toBe(
      true
    );
  });
});
