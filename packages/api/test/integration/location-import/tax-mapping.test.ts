/**
 * Location CSV import script: the `taxMapping` setting (which taxonomies hold the type,
 * audience and agency-type terms). A missing or invalid mapping is a configuration error:
 * the import fails once, up front, with one clear message, and writes nothing (the event
 * import's rule for a missing event-type mapping).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  api,
  DataImportStatus,
  hereStub,
  importCsv,
  locationByTitle,
  prepareImport,
  readImport,
  runImportSettled,
  seedLocationTaxonomies,
} from "./helpers";

/** Mentions the missing or invalid location mapping (setting key, mapping key or taxonomy name). */
const NAMES_MAPPING =
  /taxMapping|typeOfInstitution|targetAudience|typeOfOrganisation|type of institution|einrichtungsart|taxonomy mapping|taxonomie-zuordnung/i;

/** An absolute file path of the server (POSIX or Windows), e.g. a source file in a stack or Prisma message. */
const ABSOLUTE_PATH =
  /(?:^|[\s("'`])(?:\/(?:[\w.@-]+\/)+[\w.@-]+|[A-Za-z]:\\(?:[\w.@-]+\\)+[\w.@-]+)/m;

/** `taxMapping` as after a settings reset of the location keys: only the event-type mapping is left. */
const onlyEventTypeMapping = () =>
  getFactories().setting({
    key: "taxMapping",
    json: { eventType: String(getBaseline().eventType.taxonomyId) },
  });

/** Mentions the unmapped type-of-institution key (mapping key or taxonomy name). */
const NAMES_TYPE_KEY = /typeOfInstitution|type of institution|einrichtungsart/i;

/** Mentions the unmapped type-of-agency key (mapping key or taxonomy name). */
const NAMES_AGENCY_KEY =
  /typeOfOrganisation|type of (?:agency|organi[sz]ation)|trägerart|traegerart/i;

const sortedIds = (rows: { id: number }[]) =>
  rows.map((r) => r.id).sort((a, b) => a - b);

beforeEach(async () => {
  await hereStub();
});

describe("location CSV import: taxMapping", () => {
  it("[BUG] KB-9306 without the location taxonomy mapping the import fails once, up front, with one message naming the missing mapping; no location is written", async () => {
    await seedLocationTaxonomies();
    await onlyEventTypeMapping();
    const editor = await (await api()).loginAs("editor");
    const { importId } = await prepareImport({
      csv: "locations-en-basic.csv",
      as: editor,
    });

    await runImportSettled(importId);

    const read = await readImport(importId, editor);
    expect({
      status: read.status,
      errorCount: read.errors.length,
      namesMapping: NAMES_MAPPING.test(read.errors.join("\n")),
      locations: await testDb().location.count(),
    }).toEqual({
      status: DataImportStatus.ERROR,
      errorCount: 1,
      namesMapping: true,
      locations: 0,
    });
  });

  it("[BUG] KB-9306 with only part of the location taxonomy mapping the import fails once, up front, naming the missing keys; no location is written", async () => {
    await seedLocationTaxonomies();
    const mapping = (
      await testDb().setting.findFirst({ where: { key: "taxMapping" } })
    )?.value as { json?: Record<string, string> } | null;
    if (!mapping?.json?.targetAudience || !mapping.json.eventType)
      throw new Error("setup: taxMapping not seeded");
    await getFactories().setting({
      key: "taxMapping",
      json: {
        eventType: mapping.json.eventType,
        targetAudience: mapping.json.targetAudience,
      },
    });
    const editor = await (await api()).loginAs("editor");
    const { importId } = await prepareImport({
      csv: "locations-en-basic.csv",
      as: editor,
    });

    await runImportSettled(importId);

    const read = await readImport(importId, editor);
    const text = read.errors.join("\n");
    expect({
      status: read.status,
      errorCount: read.errors.length,
      namesTypeKey: NAMES_TYPE_KEY.test(text),
      namesAgencyKey: NAMES_AGENCY_KEY.test(text),
      locations: await testDb().location.count(),
    }).toEqual({
      status: DataImportStatus.ERROR,
      errorCount: 1,
      namesTypeKey: true,
      namesAgencyKey: true,
      locations: 0,
    });
  });

  it("[BUG] KB-9306 a re-import without the location taxonomy mapping fails and leaves the existing location's terms in place", async () => {
    const terms = await seedLocationTaxonomies();
    const editor = await (await api()).loginAs("editor");
    const first = await importCsv({
      csv: "locations-reimport-1.csv",
      as: editor,
    });
    const before = await locationByTitle("Kunsthalle Mitte");
    const expected = [
      terms.agency["Öffentlich"],
      terms.type.Museum,
      terms.audience.Kinder,
    ].sort((a, b) => a - b);
    if (
      first.status !== DataImportStatus.PROCESSED ||
      !before ||
      JSON.stringify(sortedIds(before.terms)) !== JSON.stringify(expected)
    )
      throw new Error(
        `setup: first import ${first.status}, terms ${JSON.stringify(
          before && sortedIds(before.terms)
        )}`
      );
    await onlyEventTypeMapping();

    const { importId } = await prepareImport({
      csv: "locations-reimport-1.csv",
      as: editor,
    });
    await runImportSettled(importId);

    const after = await locationByTitle("Kunsthalle Mitte");
    expect({
      status: (await readImport(importId, editor)).status,
      terms: sortedIds(after?.terms ?? []),
      primaryTerms: sortedIds(after?.primaryTerms ?? []),
    }).toEqual({
      status: DataImportStatus.ERROR,
      terms: expected,
      primaryTerms: [terms.type.Museum],
    });
  });

  it("[BUG] KB-9306 a non-numeric mapping value fails the import up front with one message naming the mapping and no server path", async () => {
    const seeded = await seedLocationTaxonomies();
    if (!seeded.type.Museum) throw new Error("setup: no type taxonomy");
    const mapping = (
      await testDb().setting.findFirst({ where: { key: "taxMapping" } })
    )?.value as { json?: Record<string, string> } | null;
    if (!mapping?.json?.targetAudience)
      throw new Error("setup: taxMapping not seeded");
    await getFactories().setting({
      key: "taxMapping",
      json: { ...mapping.json, typeOfInstitution: "abc" },
    });
    const editor = await (await api()).loginAs("editor");
    const { importId } = await prepareImport({
      csv: "locations-en-basic.csv",
      as: editor,
    });

    await runImportSettled(importId);

    const read = await readImport(importId, editor);
    const text = read.errors.join("\n");
    expect({
      status: read.status,
      errorCount: read.errors.length,
      namesMapping: NAMES_MAPPING.test(text),
      serverPath: text.match(ABSOLUTE_PATH)?.[0]?.trim() ?? null,
      locations: await testDb().location.count(),
    }).toEqual({
      status: DataImportStatus.ERROR,
      errorCount: 1,
      namesMapping: true,
      serverPath: null,
      locations: 0,
    });
  });
});
