/**
 * trim(raw) – select one recorded event per role (test plan §6 step 2) plus a
 * few ordinary events, and keep only the venues, organisers, categories,
 * accessibility entries and districts they reference. Pure and deterministic.
 * Missing roles are reported, never faked.
 */
export const ROLES = [
  "free",
  "paid",
  "multiDate",
  "endMidnight",
  "withImage",
  "venueWithAccessibility",
  "noEnglishTitle",
  "multiCategory",
  "umlautTitle",
  "paragraphDescription",
] as const;
export type FixtureRole = (typeof ROLES)[number];

const ORDINARY_COUNT = 4;

const vals = (o: unknown): any[] => (o && typeof o === "object" ? Object.values(o as object) : []);
const keys = (o: unknown): string[] => (o && typeof o === "object" ? Object.keys(o as object) : []);

export function roleMatches(role: FixtureRole, ev: any, raw: any): boolean {
  const termine = vals(ev.termine);
  switch (role) {
    case "free":
      return `${ev.event_ist_gratis}` === "1";
    case "paid":
      return `${ev.event_ist_gratis}` === "0";
    case "multiDate":
      return termine.length >= 3;
    case "endMidnight":
      return termine.some((t) => t.uhrzeit_bis === "00:00:00" && `${t.uhrzeit_bis_nutzen}` === "0");
    case "withImage":
      return typeof ev.event_datei === "string" && ev.event_datei.trim() !== "";
    case "venueWithAccessibility": {
      const venue = raw?.veranstaltungsorte?.[ev.event_veranstaltungsort_id];
      return keys(venue?.barrierefreiheit).length > 0;
    }
    case "noEnglishTitle":
      return ev.event_titel_en === "";
    case "multiCategory":
      return keys(ev.kategorie_ids).length >= 2;
    case "umlautTitle":
      return /[äöüÄÖÜß]/.test(`${ev.event_titel_de ?? ""}`);
    case "paragraphDescription":
      return `${ev.event_beschreibung_de ?? ""}`.includes("\r\n\r\n");
    default:
      return false;
  }
}

export interface TrimResult {
  feed: any;
  index: Record<string, number | number[]>;
  missingRoles: FixtureRole[];
}

export function trim(raw: any): TrimResult {
  const events = vals(raw?.events).sort((a, b) => Number(a.event_id) - Number(b.event_id));
  const chosen: number[] = [];
  const index: Record<string, number | number[]> = {};
  const missingRoles: FixtureRole[] = [];

  for (const role of ROLES) {
    const candidates = events.filter((ev) => roleMatches(role, ev, raw));
    const pick = candidates.find((ev) => !chosen.includes(Number(ev.event_id))) ?? candidates[0];
    if (!pick) {
      missingRoles.push(role);
      continue;
    }
    const id = Number(pick.event_id);
    index[role] = id;
    if (!chosen.includes(id)) chosen.push(id);
  }
  const ordinary = events.filter((ev) => !chosen.includes(Number(ev.event_id))).slice(0, ORDINARY_COUNT).map((ev) => Number(ev.event_id));
  index.ordinary = ordinary;
  chosen.push(...ordinary);

  const keep = new Set(chosen);
  const keptEvents = events.filter((ev) => keep.has(Number(ev.event_id)));

  const venueIds = new Set(keptEvents.map((ev) => `${ev.event_veranstaltungsort_id}`));
  const orgIds = new Set(keptEvents.map((ev) => `${ev.event_veranstalter_id}`));
  const catIds = new Set(keptEvents.flatMap((ev) => keys(ev.kategorie_ids)));
  const pickObj = (o: any, ids: Set<string>) =>
    Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => ids.has(k)));

  const venues = pickObj(raw?.veranstaltungsorte, venueIds);
  const bfIds = new Set(vals(venues).flatMap((v: any) => keys(v?.barrierefreiheit)));
  const organisers = pickObj(raw?.veranstalter, orgIds);
  const bezirkIds = new Set(
    [...keptEvents.map((ev) => ev.event_bezirk_id), ...vals(venues).map((v: any) => v.bezirk_id), ...vals(organisers).map((o: any) => o.bezirk_id)]
      .filter((x) => x !== undefined && x !== null)
      .map((x) => `${x}`)
  );

  const feed: any = {};
  // keep the section order of the recorded feed
  for (const section of Object.keys(raw ?? {})) {
    switch (section) {
      case "bezirke":
        feed.bezirke = pickObj(raw.bezirke, bezirkIds);
        break;
      case "kategorien":
        feed.kategorien = pickObj(raw.kategorien, catIds);
        break;
      case "barrierefreiheit":
        feed.barrierefreiheit = pickObj(raw.barrierefreiheit, bfIds);
        break;
      case "veranstalter":
        feed.veranstalter = organisers;
        break;
      case "veranstaltungsorte":
        feed.veranstaltungsorte = venues;
        break;
      case "events":
        feed.events = Object.fromEntries(keptEvents.map((ev) => [`${ev.event_id}`, ev]));
        break;
      default:
        feed[section] = raw[section];
    }
  }
  return { feed, index, missingRoles };
}
