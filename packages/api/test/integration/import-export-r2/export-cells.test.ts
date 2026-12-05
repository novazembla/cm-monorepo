/**
 * Cell contents the event export, the location export and the homepage share: the
 * publish-state labels (`utils/dataExportRun.ts › publishStateLabel`) and the plain text
 * made from HTML (`utils/htmlHelpers.ts › htmlToText`). One table per rule, one row per
 * place that uses it.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { contentSetting } from "../content/helpers";
import * as le from "../location-export/helpers";
import * as xl from "../xlsx-export/helpers";
import { PublishStatus } from "./helpers";

beforeEach(() => xl.clearExportsDir());
afterAll(() => xl.clearExportsDir());

type Lang = "en" | "de";

interface CellRow {
  label: string;
  /** Creates one record per status and returns their ids in the given order. */
  create: (statuses: number[]) => Promise<number[]>;
  /** One export in `lang`: the publish-state cell per record id. */
  labels: (lang: Lang, ids: number[]) => Promise<string[]>;
}

const eventRow = (): CellRow => ({
  label: "event export",
  create: async (statuses) => {
    const f = getFactories();
    const ids: number[] = [];
    for (const status of statuses) ids.push((await f.event({ status })).id);
    return ids;
  },
  labels: async (lang, ids) => {
    const id = await xl.createExport({ as: "editor", lang });
    const err = await xl.runExport(id);
    if (err) throw new Error(`setup: export run failed: ${err}`);
    const byId = xl.rowsById((await xl.readExportSheet(id)).sheet);
    return ids.map((i) => xl.text(byId.get(i), xl.COL.status));
  },
});

const locationRow = (label: string): CellRow => ({
  label,
  create: async (statuses) => {
    await le.locationTaxonomies();
    const f = getFactories();
    const ids: number[] = [];
    for (const status of statuses) ids.push((await f.location({ status })).id);
    return ids;
  },
  labels: async (lang, ids) => {
    const { byId } = await le.exportRows(lang);
    return ids.map((i) => le.text(byId.get(i), le.COL.status));
  },
});

// ---------------------------------------------------------------------------------------
// C1, C2 – publish state labels
// ---------------------------------------------------------------------------------------

describe("publish state labels", () => {
  it.each([eventRow(), locationRow("location export (L-XLS9)")])(
    '$label: IMPORTED and IMPORTEDWARNINGS are labelled "Imported" / "Imported with warnings" (DE "Importiert" / "Importiert mit Warnung(en)")',
    async (row) => {
      const ids = await row.create([
        PublishStatus.IMPORTED,
        PublishStatus.IMPORTEDWARNINGS,
      ]);

      expect({
        en: await row.labels("en", ids),
        de: await row.labels("de", ids),
      }).toEqual({
        en: ["Imported", "Imported with warnings"],
        de: ["Importiert", "Importiert mit Warnung(en)"],
      });
    }
  );

  it.each([eventRow(), locationRow("location export (L-XLS10)")])(
    '$label: DELETED and SUGGESTION records get their own publish-state labels, not "Unknown" (EN and DE)',
    async (row) => {
      const ids = await row.create([
        PublishStatus.DELETED,
        PublishStatus.SUGGESTION,
        PublishStatus.PUBLISHED,
      ]);

      for (const lang of ["en", "de"] as const) {
        const [deleted, suggestion, published] = await row.labels(lang, ids);
        expect(deleted, `${lang} DELETED`).not.toMatch(
          /^(Unknown|Unbekannt|)$/
        );
        expect(suggestion, `${lang} SUGGESTION`).not.toMatch(
          /^(Unknown|Unbekannt|)$/
        );
        expect(
          new Set([deleted, suggestion, published]).size,
          `${lang} labels distinct`
        ).toBe(3);
      }
    }
  );
});

// ---------------------------------------------------------------------------------------
// C3 – text from HTML
// ---------------------------------------------------------------------------------------

interface TextRow {
  label: string;
  run: () => Promise<unknown>;
  expected: unknown;
}

const HOMEPAGE = "query { homepage { missionStatement metaDesc } }";

const TEXT_ROWS: TextRow[] = [
  {
    label: "event export (description, organiser, address)",
    run: async () => {
      const ev = await getFactories().event({
        description: {
          de: "<p>Erster Absatz</p><p>Zweiter Absatz</p>",
          en: "<p>Only paragraph</p>",
        },
        organiser: "<p>Kulturverein e.V.<br/>Musterstraße 1</p>",
        address: "<p>Haus der Kultur</p><p>10115 Berlin</p>",
      });
      const id = await xl.createExport({ as: "editor", lang: "en" });
      const err = await xl.runExport(id);
      if (err) throw new Error(`setup: export run failed: ${err}`);
      const row = xl.rowsById((await xl.readExportSheet(id)).sheet).get(ev.id);
      return {
        descriptionDe: xl.text(row, xl.COL.descriptionDe),
        descriptionEn: xl.text(row, xl.COL.descriptionEn),
        organiser: xl.text(row, xl.COL.organiser),
        address: xl.text(row, xl.COL.address),
      };
    },
    expected: {
      descriptionDe: "Erster Absatz\n\nZweiter Absatz",
      descriptionEn: "Only paragraph",
      organiser: "Kulturverein e.V.\nMusterstraße 1",
      address: "Haus der Kultur\n\n10115 Berlin",
    },
  },
  {
    label: "location export (description, offers, accessibility, L-XLS11)",
    run: async () => {
      await le.locationTaxonomies();
      const loc = await getFactories().location({
        description: {
          de: "<p>Erster Absatz</p><p>Zweiter Absatz</p>",
          en: "<p>Only paragraph</p>",
        },
      });
      await testDb().location.update({
        where: { id: loc.id },
        data: {
          offers_de: "<p>Führungen<br/>Workshops</p>",
          offers_en: "<p>Guided tours</p>",
          accessibilityInformation_de: "<p>Rampe am Eingang</p>",
          accessibilityInformation_en: "<p>Ramp at the entrance</p><p>Lift</p>",
        },
      });
      const row = (await le.exportRows("en")).byId.get(loc.id);
      return {
        descriptionDe: le.text(row, le.COL.descriptionDe),
        descriptionEn: le.text(row, le.COL.descriptionEn),
        offersDe: le.text(row, le.COL.offersDe),
        offersEn: le.text(row, le.COL.offersEn),
        accessibilityDe: le.text(row, le.COL.accessibilityDe),
        accessibilityEn: le.text(row, le.COL.accessibilityEn),
      };
    },
    expected: {
      descriptionDe: "Erster Absatz\n\nZweiter Absatz",
      descriptionEn: "Only paragraph",
      offersDe: "Führungen\nWorkshops",
      offersEn: "Guided tours",
      accessibilityDe: "Rampe am Eingang",
      accessibilityEn: "Ramp at the entrance\n\nLift",
    },
  },
  {
    label: "homepage (missionStatement, metaDesc)",
    run: async () => {
      const api = await startTestApi();
      await contentSetting("homepage", "missionStatement", {
        de: "<p>Erste Zeile<br>zweite Zeile<br>dritte Zeile</p><p>Zweiter Absatz</p><p>Dritter Absatz</p>",
        en: "<p>First</p><p>Second</p><p>Third</p>",
      });
      await contentSetting("homepage", "metaDesc", {
        de: "Kultur<br>in<br>Berlin",
        en: "Culture<br/>in<br/>Berlin",
      });
      const res = await api.gql<{ homepage: unknown }>(HOMEPAGE);
      if (res.errors) throw new Error(JSON.stringify(res.errors));
      return res.data?.homepage;
    },
    expected: {
      missionStatement: {
        de: "Erste Zeile\nzweite Zeile\ndritte Zeile\n\nZweiter Absatz\n\nDritter Absatz",
        en: "First\n\nSecond\n\nThird",
      },
      metaDesc: {
        de: "Kultur\nin\nBerlin",
        en: "Culture\nin\nBerlin",
      },
    },
  },
];

describe("text from HTML", () => {
  it.each(TEXT_ROWS)(
    "$label: every line break and paragraph end is converted and the text ends without trailing newlines",
    async (row) => {
      expect(await row.run()).toEqual(row.expected);
    }
  );
});
