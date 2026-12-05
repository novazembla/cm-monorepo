import dotenv from "dotenv";

// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import type * as Prisma from "../generated/prisma/client.js";

import minimist from "minimist";
import hash from "object-hash";

import type { ApiPrismaClient } from "../db/client.js";
import { createPrismaClient } from "../db/client.js";
import {
  dataImportHeadersEvent,
  dataImportRequiredHeadersEvent,
  PublishStatus,
  caslSubject,
} from "@culturemap/core";

import logger from "../services/serviceLogging.js";
import { slugify, convertToHtml } from "../utils/index.js";
import {
  claimImportRun,
  importSlugs,
  importStatus,
  importStatusOnUpdate,
  importTermsOnUpdate,
  mapKeyToHeader,
  rowValue,
  runImportJob,
  termLookupByName,
  trimString,
} from "./lib/importRun.js";
import type { ImportRow, ImportRowContext } from "./lib/importRun.js";
import { loadMappedTaxonomies, runJobCli } from "./lib/jobRun.js";

import { daoSharedGenerateFullText } from "../dao/shared.js";

dotenv.config({ quiet: true });

/** What the rows of one run share; built once, before the first row. */
interface EventImportSetup {
  eventTypeTaxonomyId: number;
  termsEventType: Record<string, Prisma.Term>;
  locations: Record<string, Prisma.Location>;
  locationsResolved: Record<string, boolean>;
  /** Event IDs written by an earlier row of this run, and whether that row had a warning. */
  eventsThisRun: Map<string, { warned: boolean }>;
}

const eventUpdateBeginAndEnd = async (prisma: ApiPrismaClient, id: number) => {
  const eventDates: Prisma.EventDate[] = await prisma.eventDate.findMany({
    where: {
      eventId: id,
    },
    orderBy: {
      date: "asc",
    },
  });

  if (eventDates?.length > 0) {
    await prisma.event.update({
      data: {
        firstEventDate: eventDates[0].date,
        lastEventDate: eventDates[eventDates.length - 1].date,
      },
      where: {
        id,
      },
    });
  }
};

const EVENT_TYPE_KEYS = [
  "tax-event-type-1",
  "tax-event-type-2",
  "tax-event-type-3",
  "tax-event-type-4",
  "tax-event-type-5",
  "tax-event-type-6",
  "tax-event-type-7",
  "tax-event-type-8",
  "tax-event-type-9",
  "tax-event-type-10",
];

/** The event-type terms of the row; a value that names no term creates one. */
const getTermsOfRow = async (
  c: ImportRowContext<EventImportSetup>,
  row: ImportRow
): Promise<{ id: number }[]> => {
  const { prisma, state, mapping, setup } = c;

  const cellOf = (key: string) => {
    const headerKey = mapKeyToHeader(state, mapping, key);
    if (!headerKey) return undefined;

    return row[headerKey] && row[headerKey].trim() !== ""
      ? { headerKey, value: row[headerKey].trim().toLowerCase() as string }
      : undefined;
  };

  // one column after the other: the same new value in two columns creates one term
  for (const key of EVENT_TYPE_KEYS) {
    const cell = cellOf(key);

    if (cell && !setup.termsEventType[slugify(cell.value)]) {
      const termDE = row[cell.headerKey];

      state.warnings.push(
        state.t(
          `Fehlende englische Übersetzung, nutze deutschen Namen: ${termDE}`,
          `Missing English translation, using the German name: ${termDE}`
        )
      );

      const term = await prisma.term.create({
        data: {
          slug_de: `ecat-${slugify(termDE)}`,
          slug_en: `ecat-en-${slugify(termDE)}`,
          name_de: termDE,
          name_en: termDE,
          fullText: `ecat-${slugify(termDE)} ecat-en-${slugify(
            termDE
          )} ${termDE}`,
          taxonomy: {
            connect: {
              id: setup.eventTypeTaxonomyId,
            },
          },
        },
      });
      if (term) {
        setup.termsEventType[slugify(termDE.trim().toLowerCase())] = term;
        logger.info(`processEventDataImport: Created new term ${termDE}`);
        state.log.push(
          state.t(
            `Neuer Begriff erstellt ${termDE}`,
            `Created new term ${termDE}`
          )
        );
      }
    }
  }

  const ids = new Set<number>();
  for (const key of EVENT_TYPE_KEYS) {
    const cell = cellOf(key);
    const term = cell ? setup.termsEventType[slugify(cell.value)] : undefined;

    if (term?.id) ids.add(term.id);
  }

  return [...ids].map((id) => ({ id }));
};

const processDataImportedRow = async (
  c: ImportRowContext<EventImportSetup>,
  row: ImportRow
) => {
  const { prisma, state, mapping, ownerId, ability, setup } = c;

  try {
    const value = (key: string) => rowValue(state, mapping, row, key);

    let titleDe = value("title-de");
    let titleEn = value("title-en");
    const eventId = value("eventId");
    const rowLabel = row["###"] ? ` #${row["###"]}` : "";

    // every row without an Event ID would hash to the same value and update
    // one shared event, so such rows are skipped and nothing is changed
    if (eventId === "") {
      const rowTitle = titleDe || titleEn;
      state.warnings.push(
        state.t(
          `Zeile${rowLabel} übersprungen: keine Veranstaltungs-ID${
            rowTitle ? ` („${trimString(rowTitle, 60)}“)` : ""
          }`,
          `Skipped row${rowLabel}: no Event ID${
            rowTitle ? ` ("${trimString(rowTitle, 60)}")` : ""
          }`
        )
      );
      return;
    }

    // an event without a title in either language is not created
    if (titleDe === "" && titleEn === "") {
      state.warnings.push(
        state.t(
          `Zeile${rowLabel} übersprungen: kein Titel (Veranstaltungs-ID „${eventId}“)`,
          `Skipped row${rowLabel}: no title (Event ID "${eventId}")`
        )
      );
      return;
    }

    if (titleDe === "" && titleEn !== "") titleDe = titleEn;

    if (titleEn === "" && titleDe !== "") titleEn = titleDe;

    const eventHash = hash({
      eventId,
    });

    const found = await prisma.event.findFirst({
      where: {
        importedEventHash: eventHash,
      },
      include: { terms: { select: { id: true, taxonomyId: true } } },
    });
    const { terms: storedTerms = [], ...eventFields } = found ?? {};
    const eventInDb = found ? (eventFields as Prisma.Event) : null;

    // the import owner's rights decide, not those of the script: a row changes
    // only the events the owner may update, and creates only what they may create
    if (
      eventInDb &&
      !(
        ability.can("update", caslSubject("Event", eventInDb)) &&
        ability.can(
          "update",
          caslSubject("Event", {
            ...eventInDb,
            status: PublishStatus.IMPORTED,
          }),
          "status"
        )
      )
    )
      throw new Error("Access denied");

    if (
      !eventInDb &&
      !(
        ability.can(
          "create",
          caslSubject("Event", { ownerId, status: PublishStatus.IMPORTED })
        ) &&
        ability.can(
          "create",
          caslSubject("Event", { ownerId, status: PublishStatus.IMPORTED }),
          "status"
        )
      )
    )
      throw new Error("Access denied");

    const eventLocationId = value("eventLocationId");

    let locationInDb: Prisma.Location | null = null;

    let hasWarnings = false;

    if (eventLocationId !== "" && parseInt(eventLocationId, 10)) {
      if (
        !setup.locations[eventLocationId] &&
        !setup.locationsResolved[eventLocationId]
      ) {
        locationInDb = await prisma.location.findFirst({
          where: {
            eventLocationId: parseInt(eventLocationId, 10),
          },
        });

        setup.locationsResolved[eventLocationId] = true;
        if (!locationInDb) {
          state.warnings.push(
            state.t(
              `Konnte Kartenpunkt nicht mittels Veranstaltungsort ID ${eventLocationId} identifizieren`,
              `Failed to retrieve location from Event Location ID ${eventLocationId} `
            )
          );
          hasWarnings = true;
        } else {
          setup.locations[eventLocationId] = locationInDb;
        }
      } else {
        // an id that did not resolve at an earlier row still has no location
        locationInDb = setup.locations[eventLocationId] ?? null;
        if (!locationInDb) hasWarnings = true;
      }
    }

    const terms = await getTermsOfRow(c, row);

    const columnIsFree = value("isFree").toLowerCase().trim();

    const content = {
      title_de: titleDe,
      title_en: titleEn,
      description_de: convertToHtml(value("description-de")),
      description_en: convertToHtml(value("description-en")),
      address: convertToHtml(value("address")),
      organiser: convertToHtml(value("organiser")),
      isFree: columnIsFree === "ja" || columnIsFree === "yes",
      meta: {
        eventId,
        eventLocationId,
      },
      importedEventHash: eventHash,
    };

    const datesCol = value("dates");
    let datesForDb: { date: Date; begin: Date; end: Date }[] = [];

    if (datesCol !== "") {
      datesForDb = datesCol
        .split(",")
        .map((dateRow: string) => {
          try {
            const beginEnd = dateRow.split(" - ");
            if (beginEnd.length === 2) {
              const begin = new Date(beginEnd[0].trim());
              const end = new Date(beginEnd[1].trim());

              return {
                date: begin,
                begin,
                end,
              };
            }
          } catch (err) {
            // a date that cannot be read is left out
          }

          return false;
        })
        .filter((d) => d !== false);
    }

    // rows of one Event ID in this run make one event: the later rows add their dates
    const earlierRow = setup.eventsThisRun.get(eventId);
    if (earlierRow?.warned) hasWarnings = true;

    const fullTextFields = [
      ["title", "slug", "description", "address", "organiser"],
      ["title", "slug", "description"],
    ] as const;

    let writtenId: number | undefined;

    if (eventInDb?.id) {
      if (!earlierRow)
        await prisma.eventDate.deleteMany({
          where: {
            event: {
              id: eventInDb.id,
            },
          },
        });

      const updated = await prisma.event.update({
        data: {
          ...content,
          terms: importTermsOnUpdate(
            storedTerms,
            new Map([[setup.eventTypeTaxonomyId, terms.map((t) => t.id)]]),
            "always"
          ),
          dates: {
            createMany: { data: datesForDb },
          },
          fullText: daoSharedGenerateFullText(
            {
              ...content,
              slug_de: eventInDb.slug_de,
              slug_en: eventInDb.slug_en,
            },
            [...fullTextFields[0]],
            [...fullTextFields[1]]
          ),
          locations: locationInDb?.id
            ? {
                set: {
                  id: locationInDb.id,
                },
              }
            : undefined,
          status: importStatusOnUpdate(eventInDb.status, hasWarnings),
        },
        where: {
          id: eventInDb.id,
        },
      });

      if (updated?.id) {
        writtenId = updated.id;
        await eventUpdateBeginAndEnd(prisma, updated.id);
        state.log.push(
          state.t(
            `Veranstaltung Id ${updated.id} aktualisiert`,
            `Updated event id ${updated.id}`
          )
        );
      } else {
        state.errors.push(
          state.t(
            `Konnte neuen Veranstaltung für "${content.title_de}" nicht erstellen`,
            `Failed to create new event ${content.title_de}`
          )
        );
      }
    } else {
      const withSlugs = { ...content, ...importSlugs(titleDe, titleEn) };

      const created = await prisma.event.create({
        data: {
          owner: {
            connect: {
              id: ownerId,
            },
          },
          locations: locationInDb?.id
            ? {
                connect: {
                  id: locationInDb.id,
                },
              }
            : undefined,
          ...withSlugs,
          ...(terms.length > 0
            ? {
                terms: {
                  connect: terms,
                },
              }
            : {}),
          dates: {
            createMany: { data: datesForDb },
          },
          status: importStatus(hasWarnings),
          fullText: daoSharedGenerateFullText(
            withSlugs,
            [...fullTextFields[0]],
            [...fullTextFields[1]]
          ),
        },
      });

      if (created?.id) {
        writtenId = created.id;
        await eventUpdateBeginAndEnd(prisma, created.id);
        state.log.push(
          state.t(
            `Neuer Veranstaltung mit der ID ${created.id} erstellt`,
            `Created new event with id ${created.id}`
          )
        );
      } else {
        state.errors.push(
          state.t(
            `Veranstaltung für "${content.title_de}" konnte nicht erstellt werden`,
            `Failed to create new event ${content.title_de}`
          )
        );
      }
    }

    if (writtenId !== undefined)
      setup.eventsThisRun.set(eventId, { warned: hasWarnings });
  } catch (err) {
    state.errors.push(`${(err as Error).name} ${(err as Error).message}`);
  }
};

const doChores = async (argv: string[]) => {
  const args = minimist(argv, {
    //string: ['tokenURI', 'metadataURI', 'contentHash', 'metadataHash'],
  });

  if (!args.importId) throw new Error("please set an import id via --importId");

  const prisma = createPrismaClient({ connectionLimit: 1 });

  try {
    const importInDb = await claimImportRun(
      prisma,
      args.importId,
      !!args.claimed
    );

    await runImportJob<EventImportSetup>({
      prisma,
      importInDb,
      kind: "event",
      headers: dataImportHeadersEvent,
      requiredHeaders: dataImportRequiredHeadersEvent,
      setup: async ({ prisma, state }) => {
        const { eventType } = await loadMappedTaxonomies(
          prisma,
          ["eventType"],
          state.lang
        );

        return {
          eventTypeTaxonomyId: eventType.id,
          termsEventType: termLookupByName(eventType.terms),
          locations: {},
          locationsResolved: {},
          eventsThisRun: new Map(),
        };
      },
      processRow: (c, row) => processDataImportedRow(c, row),
    });
  } finally {
    await prisma.$disconnect();
    console.log("Prisma client disconnected");
  }
};

export const run = runJobCli(
  import.meta.url,
  "processEventDataImportFile",
  doChores
);
