/**
 * One-off authoring script for the dev seed events (packages/api/src/db/seed/dev/DESIGN.md, "Events from the berlin.de dump").
 * Not run by the seed; run by hand when the event set should change. Needs network once (Nominatim) for venues
 * whose coordinates are not yet in the output file.
 *
 *   node node_modules/tsx/dist/cli.mjs scripts/seed/build-event-data.ts [path/to/dump.json]   # default data/test.json
 *
 * 1. Reads a berlin.de calendar dump (json.php?c=5 shape) and anonymises it with the fixture's anonymise().
 * 2. Looks up the coordinates of the venues the events use (Nominatim, structured query, 1 request/s,
 *    generic User-Agent); coordinates already in the output file are reused, so reruns stay offline.
 * 3. Keeps venues inside the AREA ellipse around the seed centre and EVENT_TARGET of their events (deterministic,
 *    round-robin over categories so every category in range is represented).
 * 4. Writes packages/api/src/db/seed/dev/assets/berlin-de-events.json (committed).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { anonymise } from "../../packages/api/test/fixtures/berlin-de/anonymise";
import { AREA, CENTRE, distanceM, inArea } from "./area";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_FILE = join(
  REPO_ROOT,
  "packages/api/src/db/seed/dev/assets/berlin-de-events.json"
);
const SOURCE = resolve(REPO_ROOT, process.argv[2] ?? "data/test.json");

const EVENT_TARGET = 75;
const USER_AGENT = "culturemap-dev-seed-build/1.0 (open source dev tooling)";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clean = (s: unknown) => `${s ?? ""}`.replace(/\s+/g, " ").trim();

type Venue = {
  id: number;
  name: string;
  strasse: string;
  hausnummer: string;
  plz: string;
  ort: string;
  lat?: number | null;
  lng?: number | null;
  [k: string]: unknown;
};

/** An event of the berlin.de calendar feed, as far as this script reads it. */
type FeedEvent = {
  event_id: number;
  event_veranstaltungsort_id?: unknown;
  event_veranstalter_id?: unknown;
  kategorie_ids?: Record<string, unknown>;
  termine?: Record<string, { tag_von: string }>;
  [k: string]: unknown;
};

async function geocode(v: Venue): Promise<{ lat: number; lng: number } | null> {
  const street = clean(
    `${clean(v.hausnummer)} ${clean(v.strasse)}`.replace(/\//g, " ")
  );
  const params = new URLSearchParams({
    format: "jsonv2",
    limit: "1",
    countrycodes: "de",
    street,
    postalcode: clean(v.plz),
    city: "Berlin",
  });
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params}`,
    { headers: { "User-Agent": USER_AGENT } }
  );
  await sleep(1100); // Nominatim usage policy: at most 1 request per second
  if (!res.ok) throw new Error(`Nominatim ${res.status} for ${street}`);
  const hits = (await res.json()) as { lat: string; lon: string }[];
  if (!hits.length) return null;
  return {
    lat: Number(Number(hits[0].lat).toFixed(6)),
    lng: Number(Number(hits[0].lon).toFixed(6)),
  };
}

/**
 * Beyond the fixture's anonymise(): free text (descriptions, titles, date texts) can name people's
 * email addresses and phone numbers. Every email in a string becomes EMAIL, every phone-like number PHONE.
 */
const EMAIL = "kontakt@example.org";
const PHONE = "+49 30 0000000";
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// "030 12345678", "(030) 90296-3773", "+49 30 123 456", "0176/1234567"; not dates or times
const PHONE_RE = /(?:\+49[\s/-]*|\(?0)\d{2,4}\)?[\s/-]*\d[\d\s/-]{4,}\d/g;
let scrubbed = 0;
function scrubText<T>(v: T): T {
  if (typeof v === "string") {
    const out = v
      .replace(EMAIL_RE, (m) => {
        if (m === EMAIL) return m;
        scrubbed++;
        return EMAIL;
      })
      .replace(PHONE_RE, (m) => {
        if (m === PHONE) return m;
        scrubbed++;
        return PHONE;
      });
    return out as T;
  }
  if (Array.isArray(v)) return v.map(scrubText) as T;
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        /^(event_homepage|event_datei|id)$/.test(k) ? x : scrubText(x),
      ])
    ) as T;
  return v;
}

async function main() {
  const raw = JSON.parse(readFileSync(SOURCE, "utf8"));
  const anon = anonymise(raw);
  const replacedKeys = anon.replacedKeys;
  const feed = scrubText(anon.feed);
  const previous = existsSync(OUT_FILE)
    ? JSON.parse(readFileSync(OUT_FILE, "utf8"))
    : null;
  const knownCoords: Record<string, { lat: number; lng: number } | null> = {};
  for (const v of Object.values<{
    id: number;
    lat: number | null;
    lng: number;
  }>(previous?.veranstaltungsorte ?? {}))
    knownCoords[String(v.id)] =
      v.lat == null ? null : { lat: v.lat, lng: v.lng };
  for (const v of previous?.outOfRange ?? [])
    knownCoords[String(v.id)] =
      v.lat == null ? null : { lat: v.lat, lng: v.lng };

  const events: FeedEvent[] = Object.values(feed.events);
  const usedVenueIds = [
    ...new Set(events.map((e) => String(e.event_veranstaltungsort_id))),
  ];

  const inRange: Record<string, Venue> = {};
  const outOfRange: {
    id: number;
    name: string;
    lat: number | null;
    lng: number | null;
    distanceM: number | null;
  }[] = [];
  for (const id of usedVenueIds) {
    const v: Venue | undefined = feed.veranstaltungsorte[id];
    if (!v) continue;
    let point = id in knownCoords ? knownCoords[id] : undefined;
    if (point === undefined) {
      point = await geocode(v);
      console.log(
        `geocoded ${v.name}: ${point ? `${point.lat},${point.lng}` : "not found"}`
      );
    }
    const dist = point ? Math.round(distanceM(CENTRE, point)) : null;
    const entry = {
      ...v,
      name: clean(v.name),
      strasse: clean(v.strasse),
      hausnummer: clean(v.hausnummer),
      plz: clean(v.plz),
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
      distanceM: dist,
    };
    if (point && inArea(point)) inRange[id] = entry;
    else
      outOfRange.push({
        id: v.id,
        name: entry.name,
        lat: entry.lat,
        lng: entry.lng,
        distanceM: dist,
      });
  }

  // round-robin over categories (first category of each event), deterministic order by event id
  const candidates = events
    .filter(
      (e) =>
        String(e.event_veranstaltungsort_id) in inRange &&
        Object.keys(e.termine ?? {}).length > 0
    )
    .sort((a, b) => a.event_id - b.event_id);
  const byCategory = new Map<string, FeedEvent[]>();
  for (const e of candidates) {
    const key = Object.keys(e.kategorie_ids ?? {}).sort()[0] ?? "none";
    byCategory.set(key, [...(byCategory.get(key) ?? []), e]);
  }
  // multi-date events first in each bucket, so the recurring ones are kept
  for (const list of byCategory.values())
    list.sort(
      (a, b) =>
        Object.keys(b.termine ?? {}).length -
          Object.keys(a.termine ?? {}).length || a.event_id - b.event_id
    );
  const picked: FeedEvent[] = [];
  while (
    picked.length < EVENT_TARGET &&
    [...byCategory.values()].some((l) => l.length)
  ) {
    for (const list of byCategory.values()) {
      const e = list.shift();
      if (e && picked.length < EVENT_TARGET) picked.push(e);
    }
  }
  picked.sort((a, b) => a.event_id - b.event_id);

  const usedCats = new Set(
    picked.flatMap((e) => Object.keys(e.kategorie_ids ?? {}))
  );
  const usedOrganisers = new Set(
    picked.map((e) => String(e.event_veranstalter_id))
  );
  const allDates = Object.values<FeedEvent>(raw.events)
    .flatMap((e) => Object.values(e.termine ?? {}).map((t) => t.tag_von))
    .sort();

  const out = {
    _about:
      "Dev seed events, derived from a berlin.de calendar dump by scripts/seed/build-event-data.ts (anonymised with test/fixtures/berlin-de/anonymise.ts). Do not edit by hand.",
    recordedOn: allDates[0],
    centre: CENTRE,
    area: AREA,
    anonymisedKeys: replacedKeys,
    counts: {
      events: picked.length,
      venues: Object.keys(inRange).length,
      categories: usedCats.size,
    },
    kategorien: Object.fromEntries(
      [...usedCats]
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => [k, feed.kategorien[k]])
    ),
    barrierefreiheit: feed.barrierefreiheit,
    veranstalter: Object.fromEntries(
      [...usedOrganisers]
        .filter((k) => feed.veranstalter[k])
        .map((k) => [k, feed.veranstalter[k]])
    ),
    veranstaltungsorte: inRange,
    outOfRange,
    events: picked,
  };
  writeFileSync(OUT_FILE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`scrubbed ${scrubbed} emails/phone numbers in free text`);
  console.log(
    `${picked.length} events, ${Object.keys(inRange).length} venues in range, ${outOfRange.length} out of range, ${usedCats.size} categories -> ${OUT_FILE}`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
