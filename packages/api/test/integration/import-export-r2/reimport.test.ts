/**
 * Re-import of an existing record by the event and the location CSV import: the update
 * branch keeps what an editor set (slugs, status, terms of other taxonomies) and updates
 * the content of the row. One table per rule, one row per import script.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import * as ev from "../csv-import/helpers";
import * as lo from "../location-import/helpers";
import {
  CSV_HEADER,
  csvRow,
  DataImportStatus,
  prepareImportFromText,
  PublishStatus,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";

const sortedIds = (rows: { id: number }[]) =>
  rows.map((r) => r.id).sort((a, b) => a - b);

// ---------------------------------------------------------------------------------------
// B1 – slugs and status of an existing record
// ---------------------------------------------------------------------------------------

interface SlugRow {
  label: string;
  /** Imports, lets an editor publish the record, re-imports; returns before and after. */
  run: () => Promise<{
    before: { slug_de: string; slug_en: string };
    after: {
      content: string | null;
      slug_de: string;
      slug_en: string;
      status: number;
    };
    expectedContent: string;
  }>;
}

const SLUG_ROWS: SlugRow[] = [
  {
    label: "event import",
    run: async () => {
      const editor = await (await ev.api()).loginAs("editor");
      await ev.importCsv({ csv: "events-reimport-1.csv", as: editor });
      const event = expectFound(
        await ev.eventByTitle("Original Title"),
        "event"
      );
      // an editor publishes the imported event (DB write: eventUpdate without dates would drop them, Q17)
      await testDb().event.update({
        where: { id: event.id },
        data: { status: PublishStatus.PUBLISHED },
      });
      const before = expectFound(
        await testDb().event.findUnique({
          where: { id: event.id },
        }),
        "before"
      );

      const second = await ev.importCsv({
        csv: "events-reimport-2.csv",
        as: editor,
      });
      if (second.status !== DataImportStatus.PROCESSED)
        throw new Error(`setup: the re-import ended ${second.status}`);

      const after = expectFound(
        await testDb().event.findUnique({
          where: { id: event.id },
        }),
        "after"
      );
      return {
        before: { slug_de: before.slug_de, slug_en: before.slug_en },
        after: {
          content: after.title_en,
          slug_de: after.slug_de,
          slug_en: after.slug_en,
          status: after.status,
        },
        expectedContent: "Changed Title",
      };
    },
  },
  {
    label: "location import (L-CSV16)",
    run: async () => {
      await lo.hereStub();
      await lo.seedLocationTaxonomies();
      const editor = await (await lo.api()).loginAs("editor");
      const first = await lo.importCsv({
        csv: "locations-reimport-1.csv",
        as: editor,
      });
      if (first.status !== DataImportStatus.PROCESSED)
        throw new Error(`setup: first import ended ${first.status}`);
      const loc = await lo.locationByTitle("Kunsthalle Mitte");
      if (!loc) throw new Error("setup: first import created no location");
      // an editor publishes the imported location
      await testDb().location.update({
        where: { id: loc.id },
        data: { status: PublishStatus.PUBLISHED },
      });
      const before = expectFound(
        await testDb().location.findUnique({
          where: { id: loc.id },
        }),
        "before"
      );

      const second = await lo.importCsv({
        csv: "locations-reimport-description.csv",
        as: editor,
      });
      if (second.status !== DataImportStatus.PROCESSED)
        throw new Error(`setup: the re-import ended ${second.status}`);

      const after = expectFound(
        await testDb().location.findUnique({
          where: { id: loc.id },
        }),
        "after"
      );
      return {
        before: { slug_de: before.slug_de, slug_en: before.slug_en },
        after: {
          content: after.description_en,
          slug_de: after.slug_de,
          slug_en: after.slug_en,
          status: after.status,
        },
        expectedContent: "<p>New description.</p>",
      };
    },
  },
];

describe("re-import: slugs and status", () => {
  it.each(SLUG_ROWS)(
    "$label: a re-import updates the content but keeps the slugs and the PUBLISHED status an editor set",
    async (row) => {
      const { before, after, expectedContent } = await row.run();

      expect(after).toEqual({
        content: expectedContent,
        slug_de: before.slug_de,
        slug_en: before.slug_en,
        status: PublishStatus.PUBLISHED,
      });
    }
  );
});

// ---------------------------------------------------------------------------------------
// B2 – the terms a re-import does not replace
// ---------------------------------------------------------------------------------------

interface TermRow {
  label: string;
  run: () => Promise<{ expected: number[]; actual: number[] }>;
}

const TERM_ROWS: TermRow[] = [
  {
    label: "event import, a hand-added term of another taxonomy",
    run: async () => {
      const editor = await (await startTestApi()).loginAs("editor");
      const audience = await getFactories().taxonomy({
        name: "Zielgruppe",
        nameEn: "Audience",
        terms: ["Familien"],
      });
      const csv = [
        CSV_HEADER,
        csvRow({
          id: "r2-q9-a",
          de: "Familienkonzert",
          en: "Family concert",
          type: "Konzert",
        }),
      ].join("\n");
      await ev.runImportSettled(
        (await prepareImportFromText({ csv, as: editor })).importId
      );
      const event = await testDb().event.findFirst({
        where: { title_en: "Family concert" },
      });
      if (!event) throw new Error("setup: first import created no event");
      await testDb().event.update({
        where: { id: event.id },
        data: { terms: { connect: { id: audience.terms[0].id } } },
      });

      const second = await prepareImportFromText({ csv, as: editor });
      await ev.runImportSettled(second.importId);

      if (
        (await ev.importRow(second.importId))?.status !==
        DataImportStatus.PROCESSED
      )
        throw new Error("setup: the re-import did not end PROCESSED");
      const after = expectFound(
        await testDb().event.findUnique({
          where: { id: event.id },
          include: { terms: { orderBy: { id: "asc" } } },
        }),
        "after"
      );
      return {
        expected: [
          getBaseline().eventType.terms[0].id,
          audience.terms[0].id,
        ].sort((a, b) => a - b),
        actual: sortedIds(after.terms),
      };
    },
  },
  {
    label: "location import, empty term cells (L-CSV20)",
    run: async () => {
      await lo.hereStub();
      const terms = await lo.seedLocationTaxonomies();
      const editor = await (await lo.api()).loginAs("editor");
      const first = await lo.importCsv({
        csv: "locations-reimport-1.csv",
        as: editor,
      });
      if (first.status !== DataImportStatus.PROCESSED)
        throw new Error(`setup: first import ended ${first.status}`);
      const loc = await lo.locationByTitle("Kunsthalle Mitte");
      if (!loc) throw new Error("setup: first import created no location");
      const expected = [
        terms.agency.Öffentlich,
        terms.type.Museum,
        terms.audience.Kinder,
      ].sort((a, b) => a - b);
      if (JSON.stringify(sortedIds(loc.terms)) !== JSON.stringify(expected))
        throw new Error(
          `setup: first import linked terms ${JSON.stringify(sortedIds(loc.terms))}`
        );

      const second = await lo.importCsv({
        csv: "locations-reimport-empty-terms.csv",
        as: editor,
      });
      if (second.status !== DataImportStatus.PROCESSED)
        throw new Error(`setup: the re-import ended ${second.status}`);

      const after = expectFound(
        await lo.locationByTitle("Kunsthalle Mitte"),
        "after"
      );
      return { expected, actual: sortedIds(after.terms) };
    },
  },
];

describe("re-import: terms", () => {
  it.each(TERM_ROWS)(
    "$label: the re-import keeps the terms it does not replace",
    async (row) => {
      const { expected, actual } = await row.run();

      expect(actual).toEqual(expected);
    }
  );
});
