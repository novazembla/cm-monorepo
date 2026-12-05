/**
 * Data imports and exports of the dev seed, one per state the admin lists show.
 * Imports get a real CSV file and the mapping of the app's own parser (dataImportParseInitialCsv);
 * one event import and both exports are processed by the app's own scripts, so their logs and
 * files are real. Location imports are not processed: that step geocodes over the network.
 */
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
} from "@culturemap/core";

import { dataImportParseInitialCsv } from "../../../services/serviceDataImport.js";
import { OTHER_EVENTS_SHIFT_DAYS, berlin, day } from "./lib.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { SeedContext } from "./index.js";

const iso = (d: string, hm: string) => berlin(`${d} ${hm}`).toISOString();
const range = (d: string, b: string, e: string) =>
  `${iso(d, b)} - ${iso(d, e)}`;

/** Event CSV as the import wizard expects it (headers as in test/fixtures/csv/events-dates.csv). */
const eventCsv = (rows: string[][]) =>
  `${[
    [
      "Event ID",
      "Title (DE)",
      "Title (EN)",
      "Description (DE)",
      "Event type (1)",
      "Dates (ISO)",
    ],
    ...rows,
  ]
    .map((r) => r.join(";"))
    .join("\n")}\n`;

// the CSV-imported events come after the feature events on the website
const csvDay = (days: number) => day(days + OTHER_EVENTS_SHIFT_DAYS);

const EVENT_ROWS = () => [
  [
    "csv-seed-1",
    "Hofkonzert im Weitlingkiez",
    "Courtyard Concert in the Weitlingkiez",
    "Ein Sommerabend mit Jazz im Hinterhof.",
    "Musik, Konzerte",
    range(csvDay(10), "19:00", "21:30"),
  ],
  [
    "csv-seed-2",
    "Lesung: Geschichten aus Rummelsburg",
    "Reading: Stories from Rummelsburg",
    "Autor*innen aus dem Kiez lesen.",
    "Lesungen, Vorträge",
    `${range(csvDay(12), "18:00", "19:30")},${range(csvDay(19), "18:00", "19:30")}`,
  ],
  [
    "csv-seed-3",
    "Ausstellung: Lichtenberg in Bildern",
    "Exhibition: Lichtenberg in Pictures",
    "Fotografien aus 100 Jahren.",
    "Ausstellungen",
    range(csvDay(14), "10:00", "18:00"),
  ],
];

/** Location CSV (headers as in test/fixtures/csv-locations/locations-en-basic.csv). */
const LOCATION_CSV = `${[
  "###;Title (DE);Title (EN);Name of Agency;Type of Agency (1);Type (primary);Type (2);Audience (1);Audience (2);Street (1);Street (2);House number;Post code;City;Telefone number (1);E-Mail (1);Description (DE);Description (EN);Website;Berlin.de Event Location Nummer",
  "1;Projektraum Sonntagstraße;Sonntagstraße Project Space;Kunstverein Ost;Freier Träger;Kultureinrichtungen;Kulturinitiativen;Familien;Kinder/Jugendliche;Sonntagstraße;;12;10245;Berlin;+49 30 5550 7001;kontakt@projektraum.example.org;Ein kleiner Projektraum.;A small project space.;https://projektraum.example.org;",
  "2;Atelier am Fennpfuhl;Studio at the Fennpfuhl;;Privatwirtschaftlich;Freischaffende Künstler*innen;;Senior*innen;;Paul-Junius-Straße;;40;10369;Berlin;+49 30 5550 7002;kontakt@atelier-fennpfuhl.example.org;Malerei und Grafik.;Painting and printmaking.;;",
].join("\n")}\n`;

export async function seedImportsExports(ctx: SeedContext) {
  // the app's processing scripts, loaded only when this step runs
  const { run: processEventImport } = await import(
    "../../../scripts/processEventDataImportFile.js"
  );
  const { run: processEventExport } = await import(
    "../../../scripts/processEventDataExportFile.js"
  );
  const { run: processLocationExport } = await import(
    "../../../scripts/processLocationDataExportFile.js"
  );
  const { prisma, apiConfig, users } = ctx;
  const dir = join(apiConfig.baseDir, apiConfig.importDir, "seed");
  mkdirSync(dir, { recursive: true });
  let n = 0;

  /** A CSV in the import folder + its File row, as the upload route stores it. */
  const csvFile = async (name: string, content: string, ownerId: number) => {
    n += 1;
    const fileName = `${name}.csv`;
    const path = join(dir, fileName);
    writeFileSync(path, content);
    const file = await prisma.file.create({
      data: {
        nanoid: `devseedfile${String(n).padStart(3, "0")}`,
        status: FileStatus.UPLOADED,
        meta: {
          uploadFolder: "/seed",
          originalFileName: fileName,
          originalFileUrl: `${apiConfig.baseUrl.api}/seed/${fileName}`,
          originalFilePath: path,
          mimeType: "text/csv",
          size: statSync(path).size,
        },
        owner: { connect: { id: ownerId } },
      },
    });
    return { id: file.id, path };
  };

  const dataImport = async (o: {
    title: string;
    type: "event" | "location";
    lang: string;
    status: number;
    ownerId: number;
    csv?: { name: string; content: string };
    log?: string[];
    errors?: string[];
    warnings?: string[];
  }) => {
    let fileId: number | undefined;
    let parsed: {
      log: unknown;
      errors: unknown;
      warnings: unknown;
      mapping: unknown;
    } = { log: [], errors: [], warnings: [], mapping: [] };
    if (o.csv) {
      const f = await csvFile(o.csv.name, o.csv.content, o.ownerId);
      fileId = f.id;
      parsed = await dataImportParseInitialCsv(o.type, f.path, 5, o.lang);
    }
    const row = await prisma.dataImport.create({
      data: {
        title: o.title,
        type: o.type,
        lang: o.lang,
        status: o.status,
        log: (o.log ?? parsed.log) as Prisma.InputJsonValue,
        errors: (o.errors ?? parsed.errors) as Prisma.InputJsonValue,
        warnings: (o.warnings ?? parsed.warnings) as Prisma.InputJsonValue,
        mapping: (o.status === DataImportStatus.CREATED
          ? []
          : parsed.mapping) as Prisma.InputJsonValue,
        owner: { connect: { id: o.ownerId } },
        ...(fileId && o.status !== DataImportStatus.CREATED
          ? { file: { connect: { id: fileId } } }
          : {}),
      },
    });
    return row.id;
  };

  const editor = users.editor.id;
  const admin = users.administrator.id;

  // imports
  await dataImport({
    title: "Import: created, no file yet",
    type: "event",
    lang: "de",
    status: DataImportStatus.CREATED,
    ownerId: editor,
  });
  await dataImport({
    title: "Import: events, assign columns",
    type: "event",
    lang: "de",
    status: DataImportStatus.ASSIGN,
    ownerId: editor,
    csv: { name: "events-assign", content: eventCsv(EVENT_ROWS()) },
  });
  await dataImport({
    title: "Import: locations, assign columns",
    type: "location",
    lang: "en",
    status: DataImportStatus.ASSIGN,
    ownerId: admin,
    csv: { name: "locations-assign", content: LOCATION_CSV },
  });
  await dataImport({
    title: "Import: error",
    type: "event",
    lang: "en",
    status: DataImportStatus.ERROR,
    ownerId: editor,
    csv: { name: "events-error", content: eventCsv(EVENT_ROWS().slice(0, 1)) },
    errors: ["Row 2: the date range could not be read"],
  });
  const processed = await dataImport({
    title: "Import: events, processed",
    type: "event",
    lang: "de",
    status: DataImportStatus.ASSIGN,
    ownerId: editor,
    csv: { name: "events-processed", content: eventCsv(EVENT_ROWS()) },
  });
  await prisma.dataImport.update({
    where: { id: processed },
    data: { status: DataImportStatus.PROCESS },
  });
  await processEventImport([`--importId=${processed}`]);

  // exports
  const dataExport = async (o: {
    title: string;
    type: "event" | "location";
    lang: string;
    status: number;
    meta: object;
    ownerId: number;
    errors?: string[];
  }) =>
    (
      await prisma.dataExport.create({
        data: {
          title: o.title,
          type: o.type,
          lang: o.lang,
          status: o.status,
          meta: o.meta as Prisma.InputJsonValue,
          errors: (o.errors ?? []) as Prisma.InputJsonValue,
          owner: { connect: { id: o.ownerId } },
        },
      })
    ).id;

  const evExport = await dataExport({
    title: "Export: published events",
    type: "event",
    lang: "de",
    status: DataExportStatus.PROCESS,
    meta: { where: { status: { in: [4] } }, orderBy: [{ id: "asc" }] },
    ownerId: editor,
  });
  await processEventExport([`--exportId=${evExport}`]);
  const locExport = await dataExport({
    title: "Export: published locations",
    type: "location",
    lang: "en",
    status: DataExportStatus.PROCESS,
    meta: { where: { status: { in: [4] } }, orderBy: [{ id: "asc" }] },
    ownerId: admin,
  });
  await processLocationExport([`--exportId=${locExport}`]);
  await dataExport({
    title: "Export: waiting to be processed",
    type: "event",
    lang: "en",
    status: DataExportStatus.PROCESS,
    meta: { where: { status: { in: [1] } } },
    ownerId: editor,
  });
  await dataExport({
    title: "Export: error",
    type: "location",
    lang: "de",
    status: DataExportStatus.ERROR,
    meta: { where: {} },
    ownerId: editor,
    errors: ["Die Exportdatei konnte nicht geschrieben werden"],
  });
}
