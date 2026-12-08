/*
 * Daily sync of the berlin.de event calendar. Only events still flagged isImported are
 * synced: an editor who unticks isImported takes the event over, and the sync never
 * touches it again. Imported events that leave the feed, or have no future dates, are
 * deleted for good (hard delete). The events belong to the user flagged ownsEventImports.
 */
import axios, { type AxiosResponse } from "axios";
import axiosRetry from "axios-retry";
import pMap from "p-map";
import hash from "object-hash";
import { DataImportStatus, PublishStatus } from "@culturemap/core";

import logger from "../services/serviceLogging.js";

// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import type * as Prisma from "../generated/prisma/client.js";
import type {
  DataImport,
  Prisma as PrismaNamespace,
} from "../generated/prisma/client.js";

import { getApiConfig } from "../config/index.js";
import { berlinWallTime, daoEventsDeleteForGood } from "../dao/index.js";
import { retryAfterDelay } from "../utils/retryDelay.js";
import type { ApiPrismaClient } from "../db/client.js";
import { createPrismaClient } from "../db/client.js";

import { slugify, convertToHtml, isObject } from "../utils/index.js";
import {
  JobSetupError,
  loadMappedTaxonomies,
  runJobCli,
} from "./lib/jobRun.js";
import type { TaxMappingKey } from "./lib/jobRun.js";

/** How long a termin lasts when the feed marks its end time as unused. */
const UNUSED_END_MINUTES = 150;

/** A date of an event in the berlin.de feed. */
interface FeedDate {
  tag_von: string;
  uhrzeit_von?: string;
  uhrzeit_bis?: string;
  uhrzeit_bis_nutzen?: unknown;
}

/** A venue or organiser in the berlin.de feed. */
interface FeedPlace {
  name?: unknown;
  strasse?: unknown;
  hausnummer?: unknown;
  plz?: unknown;
  ort?: unknown;
  barrierefreiheit?: Record<string, unknown>;
}

/** An event in the berlin.de feed, as far as the sync reads it. */
interface FeedEvent {
  event_id: unknown;
  event_titel_de: string;
  event_titel_en: string;
  event_beschreibung_de: string;
  event_beschreibung_en: string;
  event_veranstaltungsort_id: number;
  event_veranstalter_id: number;
  event_homepage: string;
  event_ist_gratis?: unknown;
  event_last_mod: string;
  termine?: Record<string, FeedDate>;
  kategorie_ids?: Record<string, unknown>;
}

/** The berlin.de calendar response. */
interface Feed {
  events?: unknown;
  kategorien?: Record<string, { DE?: string; EN?: string }>;
  barrierefreiheit?: Record<string, { name: string }>;
  veranstaltungsorte?: Record<string, FeedPlace & { name?: string }>;
  veranstalter?: Record<string, FeedPlace>;
}

/** An accessibility term of the mapped taxonomy, found by its berlin.de key. */
interface AccessibilityTerm {
  id: number;
  name_de: string;
  berlinDeKey: string | null;
}

const getTodayInCurrentTZ = () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  today.setTime(today.getTime() + today.getTimezoneOffset() * -60000);
  return today;
};

/** A wall time of the feed as an instant; a missing or malformed value is an error naming the day and the field, before anything is written. */
const wallTimeOrThrow = (day: string, field: string, time?: string) => {
  const at = berlinWallTime(day, time ?? "");
  if (Number.isNaN(at.getTime()))
    throw new Error(`Termin am ${day}: ${field} fehlt oder ist ungültig`);

  return at;
};

/** The calendar day after a feed day (YYYY-MM-DD); a malformed day is returned unchanged for the wall-time check to reject. */
const nextDay = (day: string) => {
  const at = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return day;
  at.setUTCDate(at.getUTCDate() + 1);
  return at.toISOString().slice(0, 10);
};

/** An end earlier than the begin and before 06:00 is in the night after the begin's day; any other earlier end stays as sent. */
const endsInNextNight = (d: FeedDate) =>
  typeof d.uhrzeit_von === "string" &&
  typeof d.uhrzeit_bis === "string" &&
  d.uhrzeit_bis < d.uhrzeit_von &&
  d.uhrzeit_bis < "06:00:00";

/** Berlin wall time to an instant, one conversion per timestamp. */
const prepareDatesForDb = (dates: FeedDate[]) => {
  if (Array.isArray(dates))
    return dates.map((d) => {
      const date = wallTimeOrThrow(d.tag_von, "tag_von", "00:00:00");
      const begin = wallTimeOrThrow(d.tag_von, "uhrzeit_von", d.uhrzeit_von);
      // an end time that the feed marks as unused is no end: the date is assumed to last 2.5 hours,
      // counted as elapsed time so a clock-change night still gives 2.5 real hours
      const end =
        String(d.uhrzeit_bis_nutzen) === "0"
          ? new Date(begin.getTime() + UNUSED_END_MINUTES * 60_000)
          : wallTimeOrThrow(
              endsInNextNight(d) ? nextDay(d.tag_von) : d.tag_von,
              "uhrzeit_bis",
              d.uhrzeit_bis
            );

      return {
        date: date.toISOString(),
        begin,
        end,
      };
    });
  return dates;
};

/** The state of one run; nothing of it is kept for the next run in the same process. */
interface RunState {
  eventCategories: Record<string, number>;
  accessibilityTerms: Record<string, AccessibilityTerm>;
  log: string[];
  errors: string[];
  warnings: string[];
  importLog: DataImport | null;
  locations: Record<string, Prisma.Location | null>;
}

const newRunState = (): RunState => ({
  eventCategories: {},
  accessibilityTerms: {},
  log: [],
  errors: [],
  warnings: [],
  importLog: null,
  locations: {},
});

const getValue = (val: unknown) => {
  if (val) return `${val}`.trim() ?? "";
  return "";
};

const saveDataImportLog = async (
  prisma: ApiPrismaClient,
  run: RunState,
  status: DataImportStatus,
  owner?: Omit<Prisma.User, "password">
) => {
  const data = {
    log: run.log,
    warnings: run.warnings,
    errors: run.errors,
    status,
  };

  if (!run.importLog) {
    run.importLog = await prisma.dataImport.create({
      data: {
        title: "Berlin.de Kalender Import",
        type: "event",
        owner: {
          connect: {
            id: owner?.id ?? 0,
          },
        },
        ...data,
      },
    });
  }

  run.importLog = await prisma.dataImport.update({
    data,
    where: {
      id: run.importLog.id,
    },
  });
};

const findLocationByEventLocationId = async (
  prisma: ApiPrismaClient,
  run: RunState,
  eventLocationId: number,
  name: string | undefined
): Promise<Prisma.Location | null> => {
  if (eventLocationId.toString() in run.locations)
    return run.locations[eventLocationId.toString()];

  const location = await prisma.location.findFirst({
    where: {
      eventLocationId,
    },
  });

  if (!location) {
    run.warnings.push(
      `Fehlender Kartenpunkt für berlin.de Veranstaltungsort ID: ${eventLocationId}, Name: "${name}"`
    );
  }

  run.locations[eventLocationId.toString()] = location;
  return location;
};

const extractFullText = (data: {
  description_de: string;
  description_en: string;
  title_de: string;
  title_en: string;
  slug_de: string;
  slug_en: string;
  isFree: boolean;
  meta: unknown;
}) => {
  const meta = data.meta as {
    veranstaltungsort?: { name?: unknown; strasse?: unknown } | null;
    veranstalter?: { name?: unknown; strasse?: unknown } | null;
  } | null;
  return `
  ${data.description_de} ${data.description_en} 
  ${data.title_de} ${data.title_en} 
  ${data.slug_de} ${data.slug_en} 
  ${data.isFree ? "free freier eintritt gratis" : ""}
  ${meta?.veranstaltungsort?.name} ${meta?.veranstaltungsort?.strasse}
  ${meta?.veranstalter?.name} ${meta?.veranstalter?.strasse}
`;
};

const findEventOwner = async (
  prisma: ApiPrismaClient
): Promise<Omit<Prisma.User, "password"> | null> => {
  return prisma.user.findFirst({
    where: {
      ownsEventImports: true,
    },
    orderBy: {
      role: "asc",
    },
  });
};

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

const registerEventCategories = async (
  prisma: ApiPrismaClient,
  run: RunState,
  categories: NonNullable<Feed["kategorien"]>,
  taxonomyId: number
) => {
  const checkTerm = async (key: string) => {
    try {
      const category = categories[key];
      const termDE = category?.DE ? category.DE.trim() : "";

      if (termDE !== "") {
        // only the terms of the event-type taxonomy count: a term of the same name
        // in another taxonomy is no event type
        let term = await prisma.term.findFirst({
          where: {
            name_de: termDE,
            taxonomyId,
          },
        });

        if (!term) {
          let termEN = category?.EN ? category.EN.trim() : "";
          if (termEN === "") {
            termEN = termDE;
            run.warnings.push(
              `Fehlende englische Übersetzung, nutze deutschen Namen: ${termDE}`
            );
          }

          term = await prisma.term.create({
            data: {
              slug_de: `ecat-${slugify(termDE)}`,
              slug_en: `ecat-en-${slugify(termEN)}`,
              name_de: termDE,
              name_en: termEN,
              fullText: `ecat-${slugify(termDE)} ecat-en-${slugify(
                termDE
              )} ${termDE} ${termEN}`,
              taxonomy: {
                connect: {
                  id: taxonomyId,
                },
              },
            },
          });
          logger.info(
            `import.berlin.de: Neuer Begriff erstellt ${termDE}/${termEN}`
          );
          run.log.push(`Neuer Begriff erstellt ${termDE}/${termEN}`);
        }

        if (term?.id) run.eventCategories[`${key}`] = term.id;
      }
    } catch (err) {
      logger.error(err);
      run.errors.push(`${(err as Error).name} ${(err as Error).message}`);
    }
  };

  await pMap(Object.keys(categories), checkTerm, {
    concurrency: 1,
  });
};

const registerAccessibilityTerms = async (
  prisma: ApiPrismaClient,
  run: RunState,
  terms: NonNullable<Feed["barrierefreiheit"]>,
  taxonomyId: number
) => {
  const taxonomy = await prisma.taxonomy.findUnique({
    where: {
      id: taxonomyId,
    },
    select: {
      id: true,
      hasIcons: true,
      terms: {
        select: {
          id: true,
          name_de: true,
          berlinDeKey: true,
        },
      },
    },
  });

  if (taxonomy?.hasIcons && taxonomy?.terms?.length) {
    const checkTerm = async (key: string) => {
      try {
        const termInTax = taxonomy?.terms.find(
          (term) => term.berlinDeKey === key
        );
        if (termInTax) {
          run.accessibilityTerms[key] = termInTax;
          run.log.push(
            `Berlin.de Barrierefreiheit Begriff "${terms[key].name}" ID:${key} dem Bergriff "${termInTax.name_de}" zugewiesen`
          );
        } else {
          run.warnings.push(
            `Berlin.de Barrierefreiheit Begriff ${terms[key].name} ID:${key} konnte nicht zugewiesen werden`
          );
        }
      } catch (err) {
        logger.error(err);
        run.errors.push(`${(err as Error).name} ${(err as Error).message}`);
      }
    };

    await pMap(Object.keys(terms), checkTerm, {
      concurrency: 1,
    });
  }
};

function mapBarrierefreiheitIDsToTermIds(run: RunState, ids: string[]) {
  return ids.reduce((acc, id) => {
    if (id in run.accessibilityTerms) {
      acc.push(run.accessibilityTerms[id].id);
    }
    return acc;
  }, [] as number[]);
}

/**
 * What the response is: a feed (its events may be none: an empty list arrives as `[]`
 * from PHP's empty map) or something else, which is an error and changes nothing.
 */
const feedEventsOf = (data: unknown): Record<string, FeedEvent> => {
  if (isObject(data) && isObject(data.events))
    return data.events as Record<string, FeedEvent>;
  if (isObject(data) && Array.isArray(data.events) && data.events.length === 0)
    return {};

  throw new Error(
    "Die Antwort enthält keine Liste von Veranstaltungen (kein Kalender)"
  );
};

/** The event is identified by its id whatever the JSON type of the id is. */
const eventHashOf = (eventId: unknown) =>
  hash({
    id: /^\d+$/.test(`${eventId}`) ? Number(eventId) : eventId,
  });

/** `CALENDAR_UPDATE_ALL` is off when it is empty or "0". */
const updateAllEvents = () => {
  const value = `${process.env.CALENDAR_UPDATE_ALL ?? ""}`.trim();
  return value !== "" && value !== "0";
};

/**
 * The taxonomies the sync needs, checked before anything is read from the feed: the
 * event-type mapping always, the accessibility mapping when it is set.
 */
const loadTaxonomies = async (prisma: ApiPrismaClient) => {
  const setting = await prisma.setting.findFirst({
    where: { scope: "settings", key: "taxMapping" },
  });
  const accessibility = (
    setting?.value as { json?: { accessibility?: unknown } } | null
  )?.json?.accessibility;

  const keys: TaxMappingKey[] = ["eventType"];
  if (`${accessibility ?? ""}`.trim() !== "") keys.push("accessibility");

  return (await loadMappedTaxonomies(prisma, keys, "de")) as Partial<
    Record<TaxMappingKey, { id: number }>
  > &
    Record<"eventType", { id: number }>;
};

const doChores = async () => {
  const apiConfig = getApiConfig();
  const run = newRunState();

  const prisma = createPrismaClient({ connectionLimit: 1 });

  try {
    const client = axios.create();
    axiosRetry(client, { retries: 3, retryDelay: retryAfterDelay });

    run.log.push("Beginne DataImport Prozess");

    const eventOwner = await findEventOwner(prisma);
    if (!eventOwner?.id)
      throw Error(
        "Konnte die KartenpunktautorIn nicht bestimmen. Bitte setzen Sie bei einer NutzerIn das Attribut: DataImportBesitzerIn"
      );

    await saveDataImportLog(
      prisma,
      run,
      DataImportStatus.PROCESSING,
      eventOwner
    );

    const taxonomies = await loadTaxonomies(prisma);

    const response: AxiosResponse<Feed> = await client.get(
      apiConfig.eventDataImportUrl,
      {
        headers: { "User-Agent": "CultureMap 1.0" },
      }
    );

    const feedEvents = feedEventsOf(response.data);

    run.log.push(`Kalender von ${apiConfig.eventDataImportUrl} eingelesen`);
    await saveDataImportLog(prisma, run, DataImportStatus.PROCESSING);

    if (isObject(response?.data?.kategorien)) {
      await registerEventCategories(
        prisma,
        run,
        response?.data?.kategorien,
        taxonomies.eventType.id
      );
      await saveDataImportLog(prisma, run, DataImportStatus.PROCESSING);
    }

    if (
      isObject(response?.data?.barrierefreiheit) &&
      taxonomies.accessibility
    ) {
      await registerAccessibilityTerms(
        prisma,
        run,
        response?.data?.barrierefreiheit,
        taxonomies.accessibility.id
      );
      await saveDataImportLog(prisma, run, DataImportStatus.PROCESSING);
    }

    let today = getTodayInCurrentTZ();
    const count = Object.values(feedEvents).reduce(
      (
        cnt: {
          events: number;
          datesAll: number;
          datesCurrent: number;
        },
        event: FeedEvent
      ) => {
        const dates = Object.values(event?.termine ?? {});
        return {
          events: cnt.events + 1,
          datesAll: cnt.datesAll + dates.length,
          datesCurrent:
            cnt.datesCurrent +
            dates.filter((dF) => new Date(dF.tag_von) >= today).length,
        };
      },
      {
        events: 0,
        datesAll: 0,
        datesCurrent: 0,
      }
    );

    run.log.push(
      `${count.events} Veranstaltungen mit ${count.datesCurrent} Terminen gefunden`
    );
    run.log.push(`Beginne den import dieser ....`);
    await saveDataImportLog(prisma, run, DataImportStatus.PROCESSING);

    const updateAll = updateAllEvents();

    const processEvent = async (event: FeedEvent) => {
      try {
        const eventHash = eventHashOf(event.event_id);

        let eventInDb:
          | (Prisma.Event & { locations?: Prisma.Location[] })
          | null = await prisma.event.findFirst({
          where: {
            importedEventHash: eventHash,
          },
          include: {
            locations: true,
          },
        });

        const location = await findLocationByEventLocationId(
          prisma,
          run,
          event?.event_veranstaltungsort_id ?? 0,
          response?.data?.veranstaltungsorte?.[event.event_veranstaltungsort_id]
            ?.name
        );

        today = getTodayInCurrentTZ();
        const dates = Object.values(event?.termine ?? {}).filter(
          (dF) => new Date(dF.tag_von) >= today
        );

        const veranstalter =
          response?.data?.veranstalter?.[event?.event_veranstalter_id] ?? null;

        const veranstaltungsort =
          response?.data?.veranstaltungsorte?.[
            event?.event_veranstaltungsort_id
          ] ?? null;

        let mappedIds: number[] = [];

        if (Object.keys(event?.kategorie_ids ?? {}).length) {
          mappedIds = Object.keys(event.kategorie_ids ?? {}).reduce(
            (agg: number[], kKey: string) => {
              if (run.eventCategories[kKey])
                agg.push(run.eventCategories[kKey]);
              return agg;
            },
            []
          );
        }

        const mappedBarriereFreiheitTerms =
          typeof veranstaltungsort?.barrierefreiheit === "object" &&
          Object.keys(veranstaltungsort?.barrierefreiheit)?.length
            ? mapBarrierefreiheitIDsToTermIds(
                run,
                Object.keys(veranstaltungsort?.barrierefreiheit)
              )
            : [];
        mappedIds = [...mappedIds, ...mappedBarriereFreiheitTerms];

        const titleEn =
          event.event_titel_en !== ""
            ? event.event_titel_en
            : event.event_titel_de;
        const sharedData = {
          description_de: convertToHtml(event.event_beschreibung_de),
          description_en: convertToHtml(event.event_beschreibung_en ?? ""),
          title_de: event.event_titel_de,
          title_en: titleEn,
          slug_de: `veranstaltung-${slugify(event.event_titel_de)}-${
            event.event_id
          }`,
          slug_en: `event-${slugify(titleEn)}-${event.event_id}`,

          organiser: convertToHtml(
            [
              getValue(veranstalter?.name),
              `${getValue(veranstalter?.strasse)} ${getValue(veranstalter?.hausnummer)}`,
              `${getValue(veranstalter?.plz)} ${getValue(veranstalter?.ort)}`,
            ]
              .join("\n")
              .trim()
          ),
          address: convertToHtml(
            [
              getValue(veranstaltungsort?.name),
              `${getValue(veranstaltungsort?.strasse)} ${getValue(veranstaltungsort?.hausnummer)}`,
              `${getValue(veranstaltungsort?.plz)} ${getValue(veranstaltungsort?.ort)}`,
            ]
              .join("\n")
              .trim()
          ),
          socialMedia: {
            website: event.event_homepage,
          },
          meta: {
            event,
            veranstalter,
            veranstaltungsort,
            lastUpdate: new Date().toUTCString(),
          } as unknown as PrismaNamespace.InputJsonValue,
          // the feed sends 1 as a number, an older one as the text "1"
          isFree: `${event?.event_ist_gratis}` === "1",
          isImported: true,
        };

        const datesForDb = prepareDatesForDb(dates);

        let terms = {};

        if (!eventInDb) {
          if (dates.length > 0) {
            if (mappedIds.length > 0) {
              terms = {
                terms: {
                  connect: mappedIds.map((id: number) => ({
                    id,
                  })),
                },
              };
            }

            const data = {
              ...sharedData,
              ...terms,
              dates: {
                createMany: { data: datesForDb },
              },
              importedEventHash: eventHash,
              status: PublishStatus.PUBLISHED,
              owner: {
                connect: {
                  id: eventOwner.id,
                },
              },
              ...(location
                ? {
                    locations: {
                      connect: {
                        id: location.id,
                      },
                    },
                  }
                : {}),
            };

            eventInDb = await prisma.event.create({
              data: {
                ...data,
                fullText: extractFullText(data),
              },
            });

            if (eventInDb) {
              await eventUpdateBeginAndEnd(prisma, eventInDb.id);

              run.log.push(
                `Neue Veranstaltung mit der ID: ${eventInDb?.id} erstellt`
              );
            }
          } else {
            run.log.push(
              `Überspringe die Veranstaltung (berlin.de ID: ${event?.event_id}) da diese keine zukünftigen Termine hat`
            );
          }
        } else {
          if (!eventInDb.isImported) {
            run.log.push(
              `Überspringe Veranstaltung ID: ${eventInDb?.id} (berlin.de id: ${event.event_id}) da sie vom DataImport ausgenommen wurde`
            );
          } else {
            if (dates.length > 0) {
              let skip = false;
              const lastUpdate = (eventInDb.meta as { lastUpdate?: string })
                .lastUpdate;
              if (lastUpdate) {
                const updated = new Date(lastUpdate);
                const modified = new Date(
                  new Date().setTime(parseInt(event.event_last_mod, 10) * 1000)
                );
                skip = modified < updated && !updateAll;
              }

              if (
                location &&
                (!eventInDb.locations ||
                  eventInDb.locations.length === 0 ||
                  (eventInDb.locations.length &&
                    !eventInDb.locations.find((l) => l.id === location.id)))
              ) {
                // location needs update
                skip = false;
              }

              if (!skip) {
                await prisma.eventDate.deleteMany({
                  where: {
                    event: {
                      id: eventInDb.id,
                    },
                  },
                });

                // an event that lost all its categories loses its terms too
                terms = {
                  terms: {
                    set: mappedIds.map((id: number) => ({
                      id,
                    })),
                  },
                };

                const data = {
                  ...sharedData,
                  ...terms,
                  dates: {
                    createMany: { data: datesForDb },
                  },
                  locations: {
                    set: location
                      ? [
                          {
                            id: location.id,
                          },
                        ]
                      : [],
                  },
                };

                eventInDb = await prisma.event.update({
                  data: {
                    ...data,
                    fullText: extractFullText(data),
                  },
                  where: {
                    id: eventInDb.id,
                  },
                });

                await eventUpdateBeginAndEnd(prisma, eventInDb.id);

                // TODO: that next.js trigger updates on frontend via get request
                run.log.push(
                  `Veranstaltung : ${eventInDb?.id} (berlin.de id: ${event.event_id}) aktualisiert`
                );
              } else {
                run.log.push(
                  `Überspringe Veranstaltung ID: ${eventInDb?.id} (berlin.de id: ${event.event_id}) da die Daten in der Datenbank aktuell sind`
                );
              }
            } else {
              // TODO: that next.js trigger updates on frontend via get request
              await daoEventsDeleteForGood(prisma, [eventInDb.id]);
              run.log.push(
                `Lösche Veranstaltung ID: ${eventInDb?.id} (berlin.de id: ${event.event_id}) da keine zukünftigen Termine mehr vorhanden sind`
              );
            }
          }
        }
      } catch (err) {
        logger.error(err);
        run.errors.push(`${(err as Error).name} ${(err as Error).message}`);
      }
      await saveDataImportLog(prisma, run, DataImportStatus.PROCESSING);
    };

    await pMap(Object.values(feedEvents), processEvent, {
      concurrency: 1,
    });

    const toBeDeleted = await prisma.event.findMany({
      select: {
        id: true,
        slug_de: true,
        slug_en: true,
      },
      where: {
        isImported: true,
        importedEventHash: {
          not: {
            in: Object.values(feedEvents).map((event) =>
              eventHashOf(event.event_id)
            ),
          },
        },
      },
    });

    if (toBeDeleted && toBeDeleted.length > 0) {
      // TODO: that next.js trigger updates on frontend via get request
      const deleted = await daoEventsDeleteForGood(
        prisma,
        toBeDeleted.map((e) => e.id)
      );
      run.log.push(
        `Löschte ${deleted} nicht mehr im Kalender vorhandene Veranstaltungen.`
      );
    }

    run.log.push("Importierung beendet");
    await saveDataImportLog(prisma, run, DataImportStatus.PROCESSED);

    logger.info(
      `import.berlin.de: errors: ${run.errors.length}, warnings: ${run.warnings.length}, log: ${run.log.length}`
    );
    logger.info("import.berlin.de: done");
  } catch (err) {
    // a mapping that is not set is a message for the admin, not an error with a stack
    const message =
      err instanceof JobSetupError
        ? (err as Error).message
        : `${(err as Error).name} ${(err as Error).message}`;
    logger.error(`import.berlin.de: ${message}`);
    run.errors.push(`import.berlin.de: ${message}`);
    logger.debug(JSON.stringify(err));

    // the import is recorded as failed once its record exists
    if (run.importLog) {
      try {
        await saveDataImportLog(prisma, run, DataImportStatus.ERROR);
      } catch (saveErr) {
        logger.error(
          `import.berlin.de: ${(saveErr as Error).name} ${(saveErr as Error).message}`
        );
      }
    }

    throw err;
  } finally {
    await prisma.$disconnect();
    console.log("Prisma client disconnected");
  }
};

export const run = runJobCli(
  import.meta.url,
  "import.berlin.de.calendar",
  doChores
);
