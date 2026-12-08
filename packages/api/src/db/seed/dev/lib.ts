/**
 * Helpers of the dev seed: guard, deterministic random numbers, Berlin wall-time dates
 * relative to the run day, and the search text as the DAOs build it.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { daoSharedGenerateFullText } from "../../../dao/shared.js";
import { slugify } from "../../../utils/tools.js";

export { slugify };

/* ----------------------------------------------------------------- assets */

/** Absolute path of a file under ./assets (read at run time; nothing is bundled). */
export const assetPath = (rel: string) =>
  fileURLToPath(new URL(`./assets/${rel}`, import.meta.url));

/** A venue or organiser of the recorded berlin.de feed. */
export interface BerlinFeedPlace {
  id: number;
  name: string;
  strasse: string;
  hausnummer: string;
  plz: string;
  ort: string;
  adresszusatz?: string;
  lat?: number | null;
  lng?: number | null;
  barrierefreiheit?: Record<string, unknown>;
  [key: string]: unknown;
}

/** One date of an event in the recorded berlin.de feed. */
export interface BerlinFeedDate {
  tag_von: string;
  uhrzeit_von: string;
  uhrzeit_bis: string;
  uhrzeit_bis_nutzen?: number | string;
  [key: string]: unknown;
}

/** One event of the recorded berlin.de feed. */
export interface BerlinFeedEvent {
  event_id: number;
  event_titel_de: string;
  event_titel_en: string;
  event_beschreibung_de: string;
  event_beschreibung_en: string;
  event_veranstalter_id: number;
  event_veranstaltungsort_id: number;
  event_homepage: string;
  event_ist_gratis: number | string;
  termine: Record<string, BerlinFeedDate>;
  kategorie_ids?: Record<string, unknown>;
  [key: string]: unknown;
}

/** The recorded berlin.de feed in assets/berlin-de-events.json. */
export interface BerlinEventData {
  recordedOn: string;
  kategorien: Record<string, { DE: string; EN: string }>;
  veranstalter: Record<string, BerlinFeedPlace>;
  veranstaltungsorte: Record<string, BerlinFeedPlace>;
  events: BerlinFeedEvent[];
  [key: string]: unknown;
}

export const readJsonAsset = <T = unknown>(rel: string): T =>
  JSON.parse(readFileSync(assetPath(rel), "utf8")) as T;

/* ------------------------------------------------------------------ guard */

const LOCAL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
  "host.docker.internal",
]);

/**
 * The seed empties every table. It runs only against a database on this machine,
 * never with NODE_ENV=production, and only with --reset.
 */
export function assertSafeToSeed(
  databaseUrl: string | undefined,
  argv: string[]
): void {
  if (process.env.NODE_ENV === "production")
    throw new Error("[dev-seed] NODE_ENV=production – refusing to run");
  if (!argv.includes("--reset"))
    throw new Error(
      "[dev-seed] the dev seed empties the database first; run it with --reset to confirm"
    );
  if (!databaseUrl) throw new Error("[dev-seed] DATABASE_URL is missing");
  let host: string;
  try {
    host = new URL(databaseUrl).hostname;
  } catch {
    throw new Error("[dev-seed] DATABASE_URL is not a valid URL");
  }
  if (!LOCAL_HOSTS.has(host))
    throw new Error(
      `[dev-seed] database host "${host}" is not local – refusing to empty it`
    );
}

/* ------------------------------------------------------------ randomness */

/** Seeded PRNG (mulberry32): the same seed gives the same data set on every run. */
export function createRng(seed = 20261123) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) =>
    min + Math.floor(next() * (max - min + 1));
  const pick = <T>(arr: readonly T[]): T =>
    arr[Math.floor(next() * arr.length)];
  const sample = <T>(arr: readonly T[], n: number): T[] => {
    const copy = [...arr];
    const out: T[] = [];
    while (out.length < n && copy.length)
      out.push(copy.splice(Math.floor(next() * copy.length), 1)[0]);
    return out;
  };
  return { next, int, pick, sample, chance: (p: number) => next() < p };
}

/* ------------------------------------------------------------------ dates */

const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const parts = (d: Date) => {
  const o: Record<string, number> = {};
  for (const p of fmt.formatToParts(d))
    if (p.type !== "literal") o[p.type] = parseInt(p.value, 10);
  return o;
};

function berlinOffsetMinutes(d: Date): number {
  const p = parts(d);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second
  );
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** "YYYY-MM-DD[ HH:MM[:SS]]" as Berlin wall time. */
export function berlin(wall: string): Date {
  const m =
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      wall.trim()
    );
  if (!m) throw new Error(`berlin(): cannot parse "${wall}"`);
  const [, y, mo, d, h = "0", mi = "0", s = "0"] = m;
  const guess = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  let t = guess - berlinOffsetMinutes(new Date(guess)) * 60000;
  t = guess - berlinOffsetMinutes(new Date(t)) * 60000;
  return new Date(t);
}

/** Calendar day of `d` in Berlin, "YYYY-MM-DD". */
export function toBerlinDay(d: Date): string {
  const p = parts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(
    p.day
  ).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" + n days. */
export function addDays(day: string, n: number): string {
  const t =
    Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) +
    n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` ("YYYY-MM-DD"). */
export function daysBetween(a: string, b: string): number {
  const t = (d: string) =>
    Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86400000);
}

/** 0 = Monday … 6 = Sunday */
export function weekday(day: string): number {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** The run day in Berlin; every relative date of the seed hangs on it. */
export const TODAY = toBerlinDay(new Date());

/** Day relative to the run day. */
export const day = (days: number) => addDays(TODAY, days);

/**
 * Days by which the events that are not feature events (the berlin.de dump and the CSV-imported
 * events) are moved later. The website lists events by first date, so with this shift the feature
 * events (first dates up to 31 days ahead) come first; the moved events still start well inside
 * the website's 100-day look-ahead window, so all of them stay listed.
 */
export const OTHER_EVENTS_SHIFT_DAYS = 35;

/** The next Saturday after the run day (or the run day itself when it is a Saturday). */
export const nextSaturday = () => day((5 - weekday(TODAY) + 7) % 7);

export type DateRow = { date: Date; begin: Date; end: Date };

/**
 * One EventDate row: midnight of the day, begin and end in Berlin time. An end at or after the
 * begin is on the same day; an earlier end before 06:00 runs into the next night; any other
 * earlier end is a mistake in the seed data.
 */
export function dateRow(dayStr: string, begin: string, end: string): DateRow {
  if (end < begin && end >= "06:00") {
    throw new Error(
      `dateRow(): end ${end} is before begin ${begin} and not in the night`
    );
  }
  const endDay = end < begin ? addDays(dayStr, 1) : dayStr;
  return {
    date: berlin(dayStr),
    begin: berlin(`${dayStr} ${begin}`),
    end: berlin(`${endDay} ${end}`),
  };
}

/** The length of a termin whose end the berlin.de feed marks as unused, as the import assumes it. */
export const UNUSED_END_MINUTES = 150;

/** firstEventDate / lastEventDate as the DAO denormalises them (earliest and latest `date`). */
export function firstAndLast(dates: DateRow[]): {
  firstEventDate: Date | null;
  lastEventDate: Date | null;
} {
  if (!dates.length) return { firstEventDate: null, lastEventDate: null };
  const sorted = [...dates].sort((a, b) => a.date.getTime() - b.date.getTime());
  return {
    firstEventDate: sorted[0].date,
    lastEventDate: sorted[sorted.length - 1].date,
  };
}

/* ------------------------------------------------------------- full text */

/** `fullText` exactly as the model's DAO writes it (same function, same key list). */
export function fullText(
  data: Record<string, unknown>,
  keys: string[],
  translatedColumns?: string[]
): string {
  return daoSharedGenerateFullText(data, keys, translatedColumns);
}

/* ------------------------------------------------------------- geography */

export const CENTRE = { lat: 52.511721, lng: 13.497919 };
/** Lichtenberg is long north–south and narrow east–west (owner decision). */
export const AREA = { northSouthM: 9000, eastWestM: 7000 };

export function distanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function inArea(p: { lat: number; lng: number }): boolean {
  const ns = distanceM(CENTRE, { lat: p.lat, lng: CENTRE.lng });
  const ew = distanceM(CENTRE, { lat: CENTRE.lat, lng: p.lng });
  return (ns / AREA.northSouthM) ** 2 + (ew / AREA.eastWestM) ** 2 <= 1.0000001;
}

/** A point `metres` from `p` towards `bearingDeg` (0 = north, 90 = east). */
export function offset(
  p: { lat: number; lng: number },
  metres: number,
  bearingDeg: number
) {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (metres * Math.cos(rad)) / 111320;
  const dLng =
    (metres * Math.sin(rad)) / (111320 * Math.cos((p.lat * Math.PI) / 180));
  return {
    lat: Number((p.lat + dLat).toFixed(6)),
    lng: Number((p.lng + dLng).toFixed(6)),
  };
}

/* ------------------------------------------------------------------ html */

export const p = (...paragraphs: string[]) =>
  paragraphs.map((t) => `<p>${t}</p>`).join("");
