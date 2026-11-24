/**
 * C6 (test plan Appendix B, contract): the event CSV import header definitions.
 * CSV files written by editors (and the XLSX export, which reuses the labels)
 * depend on these exact strings. Snapshot: __snapshots__/import-headers.test.ts.snap.
 */
import { describe, expect, it } from "vitest";
import {
  dataImportHeadersEvent,
  dataImportRequiredHeadersEvent,
} from "@culturemap/core";

describe("contract: event import headers (C6)", () => {
  it("C6 dataImportHeadersEvent matches the snapshot", () => {
    expect(dataImportHeadersEvent).toMatchSnapshot();
  });

  it("C6 dataImportRequiredHeadersEvent matches the snapshot", () => {
    expect(dataImportRequiredHeadersEvent).toMatchSnapshot();
  });

  it("C6 every required header key is a defined header", () => {
    const keys = Object.values(dataImportRequiredHeadersEvent).flat();
    expect(keys.filter((k) => !(k in dataImportHeadersEvent))).toEqual([]);
  });
});
