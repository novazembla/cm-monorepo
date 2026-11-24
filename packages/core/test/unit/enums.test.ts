/**
 * C4 (test plan Appendix B, contract): the numeric enums of @culturemap/core.
 * Their values are stored in the database and sent by the admin SPA, so a
 * renumbering is a breaking change. Snapshot: __snapshots__/enums.test.ts.snap.
 */
import { describe, expect, it } from "vitest";
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
  ImageCropPosition,
  ImageStatus,
  PublishStatus,
} from "@culturemap/core";

/** Name → number pairs only (TypeScript numeric enums also carry the reverse mapping). */
const pairs = (e: Record<string, string | number>) =>
  Object.fromEntries(
    Object.entries(e).filter(([, v]) => typeof v === "number")
  );

describe("contract: numeric enums (C4)", () => {
  it("C4 enum values match the snapshot", () => {
    expect({
      DataExportStatus: pairs(DataExportStatus),
      DataImportStatus: pairs(DataImportStatus),
      FileStatus: pairs(FileStatus),
      ImageCropPosition: pairs(ImageCropPosition),
      ImageStatus: pairs(ImageStatus),
      PublishStatus: pairs(PublishStatus),
    }).toMatchSnapshot();
  });
});
