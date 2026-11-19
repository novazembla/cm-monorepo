/**
 * berlin.de feed amendments (test plan §6, WP3). Pure functions: nothing here
 * reads files, the clock or the network.
 *
 *   const base = loadBerlinBase();                       // support/fixture-server.ts
 *   const feed = variant(base,
 *     pick([IDX.free, IDX.multiDate]),                   // keep only these events
 *     patchEvent(IDX.free, { event_ist_gratis: "1" }),
 *     addEvent({ id: SYNTHETIC_ID, termine: [termin({ day: "2027-01-15", from: "11:00", to: "12:00" })] }),
 *     setLastMod("all", before(now)),
 *   );
 *
 * `variant()` deep-copies `base` and applies the mods in order; the mods mutate
 * that copy only. Synthetic events use ids 9000001+ (SYNTHETIC_ID), synthetic
 * termine 9100001+. DST and season days are derived from `recordedAt`
 * (base.meta.json), so re-recording the feed never breaks them.
 */

export type BerlinFeed = Record<string, any> & { events: any };
export type FeedMod = (feed: BerlinFeed) => void;

/** First synthetic event id (§6). */
export const SYNTHETIC_ID = 9000001;
let terminCounter = 9100000;

/** Deep copy of `base` with `mods` applied in order. */
export function variant(base: BerlinFeed, ...mods: FeedMod[]): BerlinFeed {
  const feed = structuredClone(base);
  for (const mod of mods) mod(feed);
  return feed;
}

/* ---------------------------------------------------------------- termine */

export interface TerminSpec {
  /** "YYYY-MM-DD" */
  day: string;
  /** "HH:MM" or "HH:MM:SS"; default "10:00" */
  from?: string;
  /** "HH:MM" or "HH:MM:SS"; default "12:00" */
  to?: string;
  fromUse?: 0 | 1;
  toUse?: 0 | 1;
  id?: number;
}

const hms = (t: string) => (t.length === 5 ? `${t}:00` : t);

/** One termin in the recorded shape (tag_bis = tag_von, as observed on every recorded termin). */
export function termin(spec: TerminSpec, eventId = 0): Record<string, any> {
  const id = spec.id ?? (terminCounter += 1);
  return {
    id,
    veranstaltung: eventId,
    tag_von: spec.day,
    tag_bis: spec.day,
    uhrzeit_von: hms(spec.from ?? "10:00"),
    uhrzeit_bis: hms(spec.to ?? "12:00"),
    uhrzeit_von_nutzen: spec.fromUse ?? 1,
    uhrzeit_bis_nutzen: spec.toUse ?? 1,
    verbleibend: 1,
    letztes_vorkommen: spec.day,
  };
}

const termineMap = (eventId: number | string, termine: (TerminSpec | Record<string, any>)[]) => {
  const out: Record<string, any> = {};
  for (const t of termine) {
    const row = "tag_von" in t ? { ...t, veranstaltung: Number(eventId) } : termin(t as TerminSpec, Number(eventId));
    out[String(row.id)] = row;
  }
  return out;
};

/* ---------------------------------------------------------------- events */

const eventsOf = (feed: BerlinFeed): Record<string, any> => {
  if (!feed.events || Array.isArray(feed.events) || typeof feed.events !== "object") {
    throw new Error("variants: feed.events is not an object map");
  }
  return feed.events;
};

const getEvent = (feed: BerlinFeed, id: number | string) => {
  const ev = eventsOf(feed)[String(id)];
  if (!ev) throw new Error(`variants: event ${id} not in feed`);
  return ev;
};

const firstKey = (o: unknown): number | undefined => {
  const k = o && typeof o === "object" ? Object.keys(o as object)[0] : undefined;
  return k === undefined ? undefined : Number(k);
};

export interface SyntheticEventSpec {
  id?: number;
  title?: string;
  titleEn?: string;
  description?: string;
  descriptionEn?: string;
  termine: (TerminSpec | Record<string, any>)[];
  /** default: first venue of the feed */
  venueId?: number;
  /** default: first organiser of the feed */
  organiserId?: number;
  /** category ids (keys of `kategorien`) */
  categories?: (number | string)[];
  gratis?: number | string;
  /** Date of the last modification (event_last_mod = unix seconds) */
  lastMod?: Date;
}

/** Add a synthetic event (full recorded shape). */
export function addEvent(spec: SyntheticEventSpec): FeedMod {
  return (feed) => {
    const id = spec.id ?? SYNTHETIC_ID;
    const title = spec.title ?? `Synthetische Veranstaltung ${id}`;
    eventsOf(feed)[String(id)] = {
      event_id: id,
      event_titel_de: title,
      event_titel_en: spec.titleEn ?? "",
      event_titel_fr: "",
      event_titel_ru: "",
      event_titel_tr: "",
      event_beschreibung_de: spec.description ?? `Beschreibung ${id}`,
      event_beschreibung_en: spec.descriptionEn ?? "",
      event_beschreibung_fr: "",
      event_beschreibung_ru: "",
      event_beschreibung_tr: "",
      event_veranstalter_id: spec.organiserId ?? firstKey(feed.veranstalter) ?? 0,
      event_veranstalter_telefon: "",
      event_veranstalter_adresszusatz: "",
      event_veranstalter_ansprechpartner: "",
      event_veranstaltungsort_id: spec.venueId ?? firstKey(feed.veranstaltungsorte) ?? 0,
      event_veranstaltungsort_telefon: "",
      event_veranstaltungsort_adresszusatz: "",
      event_email: "kontakt@example.org",
      event_homepage: "",
      event_homepagename: "",
      event_bezirk_id: 1,
      event_datei: "",
      event_date_text: "",
      event_datei_copyright: "",
      event_last_mod: Math.floor((spec.lastMod ?? new Date(Date.UTC(2020, 0, 1))).getTime() / 1000),
      event_ist_gratis: spec.gratis ?? 0,
      event_ist_wochenmarkt: 0,
      event_ist_ueberregional: 0,
      event_ueberregional_veranstalter: "",
      event_ueberregional_veranstaltungsort: "",
      termine: termineMap(id, spec.termine),
      kategorie_ids: Object.fromEntries((spec.categories ?? []).map((k) => [String(k), Number(k)])),
    };
  };
}

/** Keep only the listed events (all other sections stay). */
export function pick(ids: (number | string)[]): FeedMod {
  return (feed) => {
    const events = eventsOf(feed);
    const keep = new Set(ids.map(String));
    for (const k of Object.keys(events)) if (!keep.has(k)) delete events[k];
    for (const id of keep) if (!events[id]) throw new Error(`variants.pick: event ${id} not in feed`);
  };
}

/** Remove one event from the feed ("event removed from the feed"). */
export function removeEvent(id: number | string): FeedMod {
  return (feed) => {
    getEvent(feed, id);
    delete eventsOf(feed)[String(id)];
  };
}

/** Shallow-merge fields into an event, or mutate it with a function. */
export function patchEvent(id: number | string, patch: Record<string, unknown> | ((ev: any) => void)): FeedMod {
  return (feed) => {
    const ev = getEvent(feed, id);
    if (typeof patch === "function") patch(ev);
    else Object.assign(ev, patch);
  };
}

/** Delete one field of an event (e.g. `event_beschreibung_en` missing). */
export function deleteEventField(id: number | string, field: string): FeedMod {
  return patchEvent(id, (ev) => {
    delete ev[field];
  });
}

/** Replace the termine of an event. */
export function setTermine(id: number | string, termine: (TerminSpec | Record<string, any>)[]): FeedMod {
  return patchEvent(id, (ev) => {
    ev.termine = termineMap(id, termine);
  });
}

/** Set `event_last_mod` of some events ("all" = every event in the feed). */
export function setLastMod(ids: (number | string)[] | "all", at: Date): FeedMod {
  return (feed) => {
    const events = eventsOf(feed);
    const keys = ids === "all" ? Object.keys(events) : ids.map(String);
    for (const k of keys) getEvent(feed, k).event_last_mod = Math.floor(at.getTime() / 1000);
  };
}

/** Set the category ids of an event (`[]` = all categories removed). */
export function setEventCategories(id: number | string, katIds: (number | string)[]): FeedMod {
  return patchEvent(id, (ev) => {
    ev.kategorie_ids = Object.fromEntries(katIds.map((k) => [String(k), Number(k)]));
  });
}

/** `event_id` as a string (B10); the map key stays the same. */
export function eventIdAsString(id: number | string): FeedMod {
  return patchEvent(id, (ev) => {
    ev.event_id = String(ev.event_id);
  });
}

/* ---------------------------------------------------------------- sections */

/** Set or replace a category in `kategorien`. */
export function setCategory(katId: number | string, names: { DE: string; EN: string }): FeedMod {
  return (feed) => {
    feed.kategorien = feed.kategorien ?? {};
    feed.kategorien[String(katId)] = { FR: "", IT: "", RU: "", ...names };
  };
}

/** Replace the whole `events` section (e.g. `{}` or `[]`, B5). */
export function setEvents(value: unknown): FeedMod {
  return (feed) => {
    feed.events = structuredClone(value);
  };
}

/** Remove a top-level section (e.g. `veranstaltungsorte`, B9). */
export function dropSection(name: string): FeedMod {
  return (feed) => {
    delete feed[name];
  };
}

/* ---------------------------------------------------------------- days */

const iso = (y: number, m: number, d: number) =>
  `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Last Sunday of a month as "YYYY-MM-DD" (month 1–12). */
export function lastSunday(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0));
  return iso(year, month, last.getUTCDate() - last.getUTCDay());
}

/** First "YYYY-MM-DD" with the given month/day strictly after `fromDay`. */
function nextMonthDay(fromDay: string, month: number, day: number): string {
  const y = Number(fromDay.slice(0, 4));
  const candidate = iso(y, month, day);
  return candidate > fromDay ? candidate : iso(y + 1, month, day);
}

function nextLastSunday(fromDay: string, month: number): string {
  const y = Number(fromDay.slice(0, 4));
  const candidate = lastSunday(y, month);
  return candidate > fromDay ? candidate : lastSunday(y + 1, month);
}

/**
 * Days for the date-conversion cases, all after `recordedDay` ("YYYY-MM-DD", Berlin):
 * springForward / fallBack = next last Sunday of March / October;
 * winter = next 15 January; summer = next 15 July.
 */
export function seasonDays(recordedDay: string): { winter: string; summer: string; springForward: string; fallBack: string } {
  return {
    winter: nextMonthDay(recordedDay, 1, 15),
    summer: nextMonthDay(recordedDay, 7, 15),
    springForward: nextLastSunday(recordedDay, 3),
    fallBack: nextLastSunday(recordedDay, 10),
  };
}
