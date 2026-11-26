/**
 * Named e2e scenarios (test plan §4, WP7): compositions of the WP0 factories.
 * Call them after `resetAndSeed()`; they write through Prisma only.
 *
 *   const { base, f } = await resetAndSeed();
 *   const list = await eventsList35(f, base);          // 35 events, fixed updatedAt, mixed status/terms
 *   list.newestFirst[0]                                  // "Listevent 35"
 *   list.titles((e) => e.status === PublishStatus.DRAFT)
 *   const owners = await eventsMixedOwners(f, base);    // editor + contributor + administrator events
 *   const csv = eventCsv();                              // CSV text for the import wizard (P12)
 *   const imp = await csvImportReady(f, base, { status: DataImportStatus.ASSIGN });
 *   const exp = await exportReady(f, base, prisma, { fileName: "export-v.xlsx" });
 *   const t = await tourWithStops(f, { title: "Rundgang" });  // tour + 3 stops at 3 published locations (tours round)
 *
 * Determinism: all updatedAt values lie in June 2025 (before any test run), so
 * events created or saved through the UI during a test sort above them.
 */
import type { PrismaClient } from "../../packages/api/src/generated/prisma/client";
import type { Baseline } from "../../packages/api/test/support/baseline";
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
  PublishStatus,
  TOUR_PATH,
  type Factories,
} from "../../packages/api/test/support/factories";
import { berlin } from "../../packages/api/test/support/berlin-time";

/** Fixed browser clock for the visual specs (plan §8): a day after all seeded updatedAt values. */
export const VISUAL_NOW = berlin("2025-06-03 12:00");

const HOUR = 3_600_000;
const SEED_UPDATED_AT = berlin("2025-06-01 08:00").getTime();
const pad = (n: number) => String(n).padStart(2, "0");

export interface ListEvent {
  id: number;
  n: number;
  title: string;
  status: number;
  termName: string;
  updatedAt: Date;
}

/**
 * 35 events owned by the editor. Event n (1..35):
 * - title "Jazzabend nn" for n <= 3, otherwise "Listevent nn";
 * - status DRAFT if n % 5 === 0 (7 events), FORREVIEW if n % 7 === 0 and not DRAFT (4), else PUBLISHED (24);
 * - one "Veranstaltungsart" term: Konzert if n % 3 === 0, Theater if n % 3 === 1, Ausstellung if n % 3 === 2;
 * - updatedAt = 2025-06-01 08:00 Berlin + n hours, so the newest is n = 35.
 */
export async function eventsList35(
  f: Factories,
  base: Baseline,
  o: { ownerId?: number } = {}
) {
  const [konzert, theater, ausstellung] = base.eventType.terms;
  const events: ListEvent[] = [];
  for (let n = 1; n <= 35; n++) {
    const title = n <= 3 ? `Jazzabend ${pad(n)}` : `Listevent ${pad(n)}`;
    const status =
      n % 5 === 0
        ? PublishStatus.DRAFT
        : n % 7 === 0
          ? PublishStatus.FORREVIEW
          : PublishStatus.PUBLISHED;
    const term = n % 3 === 0 ? konzert : n % 3 === 1 ? theater : ausstellung;
    const updatedAt = new Date(SEED_UPDATED_AT + n * HOUR);
    const { id } = await f.event({
      title,
      slug: { de: `listevent-${pad(n)}`, en: `listevent-${pad(n)}-en` },
      status,
      ownerId: o.ownerId ?? base.users.editor.id,
      termIds: [term.id],
      dates: [
        { day: `2030-05-${pad(1 + (n % 28))}`, begin: "10:00", end: "18:00" },
      ],
      updatedAt,
    });
    events.push({ id, n, title, status, termName: term.name_de, updatedAt });
  }
  const newestFirst = [...events]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map((e) => e.title);
  return {
    events,
    newestFirst,
    titles: (pred: (e: ListEvent) => boolean) =>
      events.filter(pred).map((e) => e.title),
    byTitle: (title: string) => {
      const e = events.find((x) => x.title === title);
      if (!e) throw new Error(`eventsList35: no event "${title}"`);
      return e;
    },
  };
}

/**
 * Events of three owners (P7, P15):
 * - editor: "Editor Konzert" (PUBLISHED, Konzert), "Editor Entwurf" (DRAFT)
 * - contributor: "Beitrag Eins" (DRAFT, Konzert), "Beitrag Zwei" (FORREVIEW, Theater)
 * - administrator: "Admin Ausstellung" (PUBLISHED, Ausstellung)
 */
export async function eventsMixedOwners(f: Factories, base: Baseline) {
  const [konzert, theater, ausstellung] = base.eventType.terms;
  const { editor, contributor, administrator } = base.users;
  const at = (h: number) => new Date(SEED_UPDATED_AT + h * HOUR);
  const editorEvents = [
    await f.event({
      title: "Editor Konzert",
      ownerId: editor.id,
      status: PublishStatus.PUBLISHED,
      termIds: [konzert.id],
      updatedAt: at(1),
    }),
    await f.event({
      title: "Editor Entwurf",
      ownerId: editor.id,
      status: PublishStatus.DRAFT,
      updatedAt: at(2),
    }),
  ];
  const contributorEvents = [
    await f.event({
      title: "Beitrag Eins",
      ownerId: contributor.id,
      status: PublishStatus.DRAFT,
      termIds: [konzert.id],
      updatedAt: at(3),
    }),
    await f.event({
      title: "Beitrag Zwei",
      ownerId: contributor.id,
      status: PublishStatus.FORREVIEW,
      termIds: [theater.id],
      updatedAt: at(4),
    }),
  ];
  const adminEvents = [
    await f.event({
      title: "Admin Ausstellung",
      ownerId: administrator.id,
      status: PublishStatus.PUBLISHED,
      termIds: [ausstellung.id],
      updatedAt: at(5),
    }),
  ];
  return {
    editor: {
      ids: editorEvents.map((e) => e.id),
      titles: ["Editor Konzert", "Editor Entwurf"],
    },
    contributor: {
      ids: contributorEvents.map((e) => e.id),
      titles: ["Beitrag Eins", "Beitrag Zwei"],
    },
    administrator: {
      ids: adminEvents.map((e) => e.id),
      titles: ["Admin Ausstellung"],
    },
  };
}

export interface CsvEventRow {
  eventId: string;
  titleDe: string;
  titleEn?: string;
  description: string;
  eventType: string;
  /** "YYYY-MM-DD HH:MM-HH:MM" Berlin wall time; several rows of the same event are joined with "," */
  dates: string[];
}

export const DEFAULT_CSV_ROWS: CsvEventRow[] = [
  {
    eventId: "csv-e2e-1",
    titleDe: "CSV Konzert Eins",
    titleEn: "CSV Concert One",
    description: "Ein Konzert aus der CSV-Datei",
    eventType: "Konzert",
    dates: ["2030-06-01 19:00-22:00"],
  },
  {
    eventId: "csv-e2e-2",
    titleDe: "CSV Theater Zwei",
    titleEn: "CSV Theatre Two",
    description: "Ein Theaterstück aus der CSV-Datei",
    eventType: "Theater",
    dates: ["2030-06-02 20:00-22:30", "2030-06-03 20:00-22:30"],
  },
];

/**
 * Semicolon-separated event CSV as the import wizard expects it (serviceDataImport.ts).
 * Header "Beschreibung" is deliberately unknown, so the user has to map it to
 * "Description (DE)" in the mapping step; all other headers are recognised.
 */
export function eventCsv(rows: CsvEventRow[] = DEFAULT_CSV_ROWS): string {
  const iso = (day: string, hm: string) => berlin(`${day} ${hm}`).toISOString();
  const dateCell = (spec: string) => {
    const [day, range] = spec.split(" ");
    const [b, e] = range.split("-");
    return `${iso(day, b)} - ${iso(day, e)}`;
  };
  const header = [
    "Event ID",
    "Title (DE)",
    "Title (EN)",
    "Beschreibung",
    "Event type (1)",
    "Dates (ISO)",
  ];
  const lines = rows.map((r) =>
    [
      r.eventId,
      r.titleDe,
      r.titleEn ?? r.titleDe,
      r.description,
      r.eventType,
      r.dates.map(dateCell).join(","),
    ].join(";")
  );
  return [header.join(";"), ...lines].join("\n") + "\n";
}

/** The mapping the server derives from eventCsv() headers (the unknown column comes back as "unknown-1"). */
export function eventCsvMapping(
  o: { describe: "assigned" | "unassigned" } = { describe: "unassigned" }
) {
  const rows = DEFAULT_CSV_ROWS[0];
  return [
    {
      header: "Event ID",
      headerKey: "eventId",
      row: rows.eventId,
      match: "eventId",
    },
    {
      header: "Title (DE)",
      headerKey: "title-de",
      row: rows.titleDe,
      match: "title-de",
    },
    {
      header: "Title (EN)",
      headerKey: "title-en",
      row: rows.titleEn,
      match: "title-en",
    },
    {
      header: "Beschreibung",
      headerKey: "unknown-1",
      row: rows.description,
      match: o.describe === "assigned" ? "description-de" : "unknown-1",
    },
    {
      header: "Event type (1)",
      headerKey: "tax-event-type-1",
      row: rows.eventType,
      match: "tax-event-type-1",
    },
    {
      header: "Dates (ISO)",
      headerKey: "dates",
      row: "2030-06-01T17:00:00.000Z - 2030-06-01T20:00:00.000Z",
      match: "dates",
    },
  ];
}

/**
 * A CSV import owned by the editor in the given state, with an uploaded file row and
 * the mapping of eventCsv() (P13, V5). The file row points at a path that is never
 * read (these imports are not processed).
 */
export async function csvImportReady(
  f: Factories,
  base: Baseline,
  o: {
    status?: number;
    title?: string;
    describe?: "assigned" | "unassigned";
  } = {}
) {
  const status = o.status ?? DataImportStatus.ASSIGN;
  const file = await f.file({
    path: "/tmp/cm-e2e-not-read/events.csv",
    ownerId: base.users.editor.id,
    status: FileStatus.UPLOADED,
  });
  const { id } = await f.dataImport({
    type: "event",
    status,
    title: o.title ?? "CSV Import Mai",
    fileId: file.id,
    ownerId: base.users.editor.id,
    mapping: eventCsvMapping({
      describe:
        o.describe ??
        (status === DataImportStatus.ASSIGN ? "unassigned" : "assigned"),
    }),
  });
  return { id, fileId: file.id };
}

/**
 * A PROCESSED export with a file row and a log line (visual "export detail"). The file
 * is not on disk; the screen only shows its name and link.
 */
export async function exportReady(
  f: Factories,
  base: Baseline,
  prisma: PrismaClient,
  o: { title?: string; fileName?: string } = {}
) {
  const fileName = o.fileName ?? "export-mai.xlsx";
  const file = await f.file({
    path: `/tmp/cm-e2e-not-read/${fileName}`,
    ownerId: base.users.editor.id,
    status: FileStatus.UPLOADED,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const { id } = await f.dataExport({
    type: "event",
    status: DataExportStatus.PROCESSED,
    title: o.title ?? "Export Mai",
    ownerId: base.users.editor.id,
    meta: {},
  });
  await prisma.dataExport.update({
    where: { id },
    data: {
      file: { connect: { id: file.id } },
      log: ["Exported 35 events"],
      updatedAt: VISUAL_NOW,
    },
  });
  return { id, fileName };
}

/**
 * A tour with stops as the admin app stores it (tours round): `stops` (default 3) published
 * locations "Tourort n" spread inside the Berlin map bounds, one tour (default PUBLISHED, owner
 * editor, title "Rundgang", path TOUR_PATH, a hero image with real files, alt text and credits in
 * both languages, so the Update form validates) and one stop per location
 * "Halt n" – owner = the tour's owner, numbers 1..n in creation order.
 */
export async function tourWithStops(
  f: Factories,
  o: {
    title?: string;
    slug?: { de: string; en: string };
    stops?: number;
    status?: number;
    ownerId?: number;
    locationStatus?: number;
  } = {}
) {
  const count = o.stops ?? 3;
  const locations: { id: number; title: string }[] = [];
  for (let n = 1; n <= count; n++) {
    const title = `Tourort ${n}`;
    const { id } = await f.location({
      title,
      status: o.locationStatus ?? PublishStatus.PUBLISHED,
      lat: 52.52 - (n - 1) * 0.005,
      lng: 13.405 + (n - 1) * 0.005,
      address: {
        street1: "Unter den Linden",
        houseNumber: String(n),
        postCode: "10117",
        city: "Berlin",
      },
    });
    locations.push({ id, title });
  }
  const title = o.title ?? "Rundgang";
  const tour = await f.tour({
    title,
    slug: o.slug,
    status: o.status ?? PublishStatus.PUBLISHED,
    ownerId: o.ownerId,
    path: TOUR_PATH,
    heroImage: {
      alt: { de: "Titelbild", en: "Hero image" },
      credits: { de: "Foto: Test", en: "Photo: Test" },
    },
    teaser: { de: "<p>Anriss</p>", en: "<p>Teaser</p>" },
    description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
    duration: { de: "2 Stunden", en: "2 hours" },
    distance: { de: "3 km", en: "3 km" },
  });
  const stops: {
    id: number;
    number: number;
    title: string;
    locationId: number;
  }[] = [];
  for (const [k, loc] of locations.entries()) {
    const stopTitle = `Halt ${k + 1}`;
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      title: stopTitle,
      teaser: { de: "<p>Anriss</p>", en: "<p>Teaser</p>" },
      description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
      ownerFromTour: true,
      numberByCount: true,
    });
    stops.push({
      id: stop.id,
      number: stop.number,
      title: stopTitle,
      locationId: loc.id,
    });
  }
  return { tour: { ...tour, title }, locations, stops };
}

/**
 * "Several pages of users" for the Users list (visual and paging journeys). The SPA lists 30 users per page
 * (`defaultPageSize` of the admin config), so the default 65 extra users plus the four baseline users fill three pages
 * (69 in all). Users are "Vorname nn Nachname nn", `nutzer-nn@example.test`, all with the password "pw-nutzer":
 * n % 3 === 0 editor, n % 3 === 1 contributor, otherwise user; every 5th has an unverified e-mail, every 11th is banned.
 * Create them before opening the list; the list is ordered by the app, not by this scenario.
 */
export async function usersSeveralPages(
  f: Factories,
  o: { extra?: number } = {}
) {
  const extra = o.extra ?? 65;
  const users: {
    id: number;
    n: number;
    email: string;
    firstName: string;
    lastName: string;
  }[] = [];
  // one second apart, newest last: the list sorts by updatedAt, and rows created in the same
  // millisecond would come back in any order
  const start = Date.now();
  for (let n = 1; n <= extra; n++) {
    const firstName = `Vorname ${pad(n)}`;
    const lastName = `Nachname ${pad(n)}`;
    const email = `nutzer-${pad(n)}@example.test`;
    const { id } = await f.user({
      role: n % 3 === 0 ? "editor" : n % 3 === 1 ? "contributor" : "user",
      firstName,
      lastName,
      email,
      password: "pw-nutzer",
      emailVerified: n % 5 !== 0,
      userBanned: n % 11 === 0,
      updatedAt: new Date(start + n * 1000),
    });
    users.push({ id, n, email, firstName, lastName });
  }
  return {
    users,
    total: extra + 4,
    pageSize: 30,
    pages: Math.ceil((extra + 4) / 30),
  };
}

/** The "Veranstaltungsart" taxonomy of the baseline is mapped already; these four complete the settings' taxonomy mapping. */
async function mappedTaxonomies(f: Factories, base: Baseline) {
  const institution = await f.taxonomy({
    name: "Einrichtungsart",
    nameEn: "Type of institution",
    modules: ["location"],
    terms: ["Museum", "Galerie"],
  });
  const organisation = await f.taxonomy({
    name: "Trägerart",
    nameEn: "Type of organisation",
    modules: ["location"],
    terms: ["Verein", "Stiftung"],
  });
  const audience = await f.taxonomy({
    name: "Zielgruppe",
    nameEn: "Target audience",
    modules: ["event"],
    terms: ["Kinder", "Erwachsene"],
  });
  const accessibility = await f.taxonomy({
    name: "Barrierefreiheit",
    nameEn: "Accessibility",
    modules: ["location"],
    terms: ["Rollstuhlgerecht", "Induktionsschleife"],
  });
  return {
    institution,
    organisation,
    audience,
    accessibility,
    eventType: { id: base.eventType.taxonomyId },
  };
}

/**
 * The homepage settings as the Homepage screen stores them (scope "homepage"; visual round of the Chakra upgrade):
 * - the mission-statement page "Über das Projekt" (published) chosen as `missionStatementPage`: without that page the public
 *   site answers 404 and the screen would picture an error state;
 * - three highlights, one of each type (event "Sommerfest am See", location "Kulturhaus Mitte", tour "Stadtrundgang Mitte"),
 *   plus a second event "Sommerkonzert im Park" that only the autocomplete finds;
 * - mission statement and meta description in both languages.
 * The highlight items carry the label the autocomplete stored (`{ id, label }`).
 */
export async function homepageSeeded(f: Factories, base: Baseline) {
  const at = (h: number) => new Date(SEED_UPDATED_AT + h * HOUR);
  const page = await f.page({ title: "Über das Projekt", updatedAt: at(1) });
  const fest = await f.event({
    title: "Sommerfest am See",
    ownerId: base.users.editor.id,
    termIds: [base.eventType.terms[0].id],
    updatedAt: at(2),
  });
  const konzert = await f.event({
    title: "Sommerkonzert im Park",
    ownerId: base.users.editor.id,
    termIds: [base.eventType.terms[0].id],
    updatedAt: at(3),
  });
  const location = await f.location({
    title: "Kulturhaus Mitte",
    updatedAt: at(4),
  });
  const tour = await f.tour({ title: "Stadtrundgang Mitte", updatedAt: at(5) });
  const item = (id: number, label: string) => ({ id, label });
  await f.setting({
    scope: "homepage",
    key: "missionStatementPage",
    json: item(page.id, "Über das Projekt"),
  });
  await f.setting({
    scope: "homepage",
    key: "highlights",
    json: [
      { type: "event", id: fest.id, item: item(fest.id, "Sommerfest am See") },
      {
        type: "location",
        id: location.id,
        item: item(location.id, "Kulturhaus Mitte"),
      },
      { type: "tour", id: tour.id, item: item(tour.id, "Stadtrundgang Mitte") },
    ],
  });
  await f.setting({
    scope: "homepage",
    key: "missionStatement",
    json: {
      de: "<p>Wir zeigen, was die Kultur der Stadt zu bieten hat: Orte, Veranstaltungen und Rundgänge an einem Platz.</p>",
      en: "<p>We show what the city's culture has to offer: places, events and tours in one place.</p>",
    },
  });
  await f.setting({
    scope: "homepage",
    key: "metaDesc",
    json: {
      de: "Kultur in der Stadt: Orte, Veranstaltungen und Rundgänge.",
      en: "Culture in the city: places, events and tours.",
    },
  });
  return { page, events: { fest, konzert }, location, tour };
}

/**
 * The settings of the Settings screen (scope "settings") with every field filled and the taxonomy mapping complete
 * (four more taxonomies are created for it), so the index shows values and the update form validates.
 * With `{ mapping: false }` the mapping stays as the baseline has it (the event type only): saving the update form then
 * fails on the four missing taxonomies.
 */
export async function settingsSeeded(
  f: Factories,
  base: Baseline,
  o: { mapping?: boolean } = {}
) {
  const html = (de: string, en: string) => ({
    de: `<p>${de}</p>`,
    en: `<p>${en}</p>`,
  });
  await f.setting({ key: "contactEmail", json: "kontakt@example.test" });
  await f.setting({
    key: "contactInfo",
    json: "<p>Kulturverwaltung, Beispielstraße 1, 10115 Berlin</p>",
  });
  await f.setting({
    key: "suggestionsIntro",
    json: html("Schlagen Sie einen Ort vor.", "Suggest a location."),
  });
  await f.setting({
    key: "suggestionsIntroEvent",
    json: html("Schlagen Sie eine Veranstaltung vor.", "Suggest an event."),
  });
  await f.setting({
    key: "suggestionsTandCInfo",
    json: html("Ich stimme den Bedingungen zu.", "I agree to the terms."),
  });
  await f.setting({
    key: "suggestionsMetaDesc",
    json: { de: "Orte vorschlagen", en: "Suggest locations" },
  });
  await f.setting({
    key: "quickSearchInfo",
    json: html(
      "Suchen Sie nach Orten und Veranstaltungen.",
      "Search for places and events."
    ),
  });
  await f.setting({
    key: "defaultMetaDesc",
    json: html("Kultur in der Stadt.", "Culture in the city."),
  });
  await f.setting({
    key: "centerOfGravity",
    json: { lat: 52.518415, lng: 13.407183 },
  });
  if (o.mapping === false) return { taxonomies: undefined };
  const taxonomies = await mappedTaxonomies(f, base);
  await f.setting({
    key: "taxMapping",
    json: {
      typeOfInstitution: String(taxonomies.institution.id),
      typeOfOrganisation: String(taxonomies.organisation.id),
      targetAudience: String(taxonomies.audience.id),
      eventType: String(base.eventType.taxonomyId),
      accessibility: String(taxonomies.accessibility.id),
    },
  });
  return { taxonomies };
}

/**
 * Pages for the Pages screens: "Über das Projekt", "Impressum", "Datenschutz", "Barrierefreiheit", "Kontakt" (published,
 * the first three) with fixed updatedAt (June 2025, newest = last); "Kontakt" is a draft. Owner: the editor.
 */
export async function pagesList(f: Factories, base: Baseline) {
  const titles = [
    "Über das Projekt",
    "Impressum",
    "Datenschutz",
    "Barrierefreiheit",
    "Kontakt",
  ];
  const pages: { id: number; title: string }[] = [];
  for (const [k, title] of titles.entries()) {
    const slug = title
      .toLowerCase()
      .replace(/ü/g, "ue")
      .replace(/[^a-z]+/g, "-");
    const { id } = await f.page({
      title,
      slug: { de: slug, en: `${slug}-en` },
      status:
        title === "Kontakt" ? PublishStatus.DRAFT : PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
      updatedAt: new Date(SEED_UPDATED_AT + (k + 1) * HOUR),
    });
    pages.push({ id, title });
  }
  return { pages };
}

/**
 * Taxonomies for the Taxonomies screens: the baseline's "Veranstaltungsart" (three terms) plus the four taxonomies of the
 * settings' mapping (two terms each) and "Schlagworte" (event and location, six terms, collects a primary term).
 */
export async function taxonomiesList(f: Factories, base: Baseline) {
  const mapped = await mappedTaxonomies(f, base);
  const tags = await f.taxonomy({
    name: "Schlagworte",
    nameEn: "Keywords",
    modules: ["event", "location"],
    collectPrimaryTerm: true,
    terms: [
      "Jazz",
      "Klassik",
      "Kinderprogramm",
      "Open Air",
      "Führung",
      "Workshop",
    ],
  });
  return { ...mapped, tags };
}
