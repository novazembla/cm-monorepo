/**
 * WP4 – CSV event import: dates and simple values (Appendix D: CSV-c7–c11).
 * Runs under TZ=Europe/Berlin (npm scripts / TEST_ENV); CSV-c10 depends on it.
 */
import { describe, expect, it } from "vitest";
import {
  api,
  DataImportStatus,
  eventByTitle,
  eventsInDb,
  importCsv,
  iso,
  prepareImport,
  readImport,
  runImportSettled,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";

describe("CSV import: dates and values", () => {
  it("CSV-c7 stores one range, several ranges and ranges separated by ',\\n' (export format); first/last event date set", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({ csv: "events-dates.csv", as: editor });
    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);

    const one = expectFound(await eventByTitle("One Range"), "one");
    expect(
      one.dates.map((d) => [iso(d.date), iso(d.begin), iso(d.end)])
    ).toEqual([
      [
        "2030-07-01T08:00:00.000Z",
        "2030-07-01T08:00:00.000Z",
        "2030-07-01T10:00:00.000Z",
      ],
    ]);
    expect([iso(one.firstEventDate), iso(one.lastEventDate)]).toEqual([
      "2030-07-01T08:00:00.000Z",
      "2030-07-01T08:00:00.000Z",
    ]);

    const three = expectFound(await eventByTitle("Three Ranges"), "three");
    expect(three.dates.map((d) => [iso(d.begin), iso(d.end)])).toEqual([
      ["2030-07-03T08:00:00.000Z", "2030-07-03T10:00:00.000Z"],
      ["2030-07-04T18:00:00.000Z", "2030-07-04T20:00:00.000Z"],
      ["2030-07-05T08:00:00.000Z", "2030-07-05T10:00:00.000Z"],
    ]);
    expect([iso(three.firstEventDate), iso(three.lastEventDate)]).toEqual([
      "2030-07-03T08:00:00.000Z",
      "2030-07-05T08:00:00.000Z",
    ]);

    const exp = expectFound(await eventByTitle("Export Format"), "exp");
    expect(exp.dates.map((d) => [iso(d.begin), iso(d.end)])).toEqual([
      ["2030-07-10T08:00:00.000Z", "2030-07-10T10:00:00.000Z"],
      ["2030-07-11T08:00:00.000Z", "2030-07-11T10:00:00.000Z"],
    ]);
    expect([iso(exp.firstEventDate), iso(exp.lastEventDate)]).toEqual([
      "2030-07-10T08:00:00.000Z",
      "2030-07-11T08:00:00.000Z",
    ]);
  });

  it("CSV-c8 drops a range with a bad separator silently and still imports the row", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "events-dates-bad-separator.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    const ev = expectFound(await eventByTitle("Bad Separator"), "ev");
    expect(ev).not.toBeNull();
    expect(ev.dates.map((d) => [iso(d.begin), iso(d.end)])).toEqual([
      ["2030-07-02T08:00:00.000Z", "2030-07-02T10:00:00.000Z"],
    ]);
  });

  it("CSV-c9 an invalid date is a row error: import ERROR, the other rows are imported", async () => {
    const editor = await (await api()).loginAs("editor");

    // the import ends in ERROR, so run() rejects: read the stored result
    const prepared = await prepareImport({
      csv: "events-dates-invalid.csv",
      as: editor,
    });
    await runImportSettled(prepared.importId);
    const result = await readImport(prepared.importId, editor);

    expect(result.status).toBe(DataImportStatus.ERROR);
    expect(result.errors).toHaveLength(1);
    expect((await eventsInDb()).map((e) => e.title_en)).toEqual([
      "Valid One",
      "Valid Three",
    ]);
  });

  it("CSV-c10 a date without offset is read as Berlin time (2030-05-01 10:00 -> 08:00Z)", async () => {
    expect(process.env.TZ).toBe("Europe/Berlin");
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "events-dates-no-offset.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const ev = expectFound(await eventByTitle("No Offset"), "ev");
    expect(ev.dates.map((d) => [iso(d.begin), iso(d.end)])).toEqual([
      ["2030-05-01T08:00:00.000Z", "2030-05-01T10:00:00.000Z"],
    ]);
  });

  it("CSV-c11 isFree: ja / yes / Yes are true, nein / empty are false", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({ csv: "events-is-free.csv", as: editor });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const byTitle = Object.fromEntries(
      (await eventsInDb()).map((e) => [e.title_en, e.isFree])
    );
    expect(byTitle).toEqual({
      "Free ja": true,
      "Free yes": true,
      "Free Yes": true,
      "Free nein": false,
      "Free empty": false,
    });
  });
});
