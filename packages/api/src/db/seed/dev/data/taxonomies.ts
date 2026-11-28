/**
 * Taxonomies of the dev seed: the ones seeded so far by seed/init.dev.ts and seed/accessibility.ts,
 * with the owner's changes: colours for Einrichtungsart, "Ausstellungen" spelled correctly, icons and
 * berlin.de keys for Barrierefreiheit, and the berlin.de categories the seeded events use in Veranstaltungsart.
 */
import { readJsonAsset } from "../lib.js";

const eventData = readJsonAsset("berlin-de-events.json");

export type TermSpec = {
  key: string;
  de: string;
  en: string;
  slug?: { de: string; en: string };
  color?: string;
  colorDark?: string;
  iconKey?: string;
  berlinDeKey?: string;
  hasReducedVisibility?: boolean;
};

export type TaxonomySpec = {
  key:
    | "typeOfInstitution"
    | "targetAudience"
    | "typeOfOrganisation"
    | "eventType"
    | "accessibility";
  name: { de: string; en: string };
  slug: { de: string; en: string };
  modules: ("location" | "event")[];
  hasColor?: boolean;
  hasIcons?: boolean;
  collectPrimaryTerm?: boolean;
  multiTerm: boolean;
  terms: TermSpec[];
};

/** The Einrichtungsart term of the events with their own place; no location carries it. */
export const EVENT_PLACE_TERM_KEY = "veranstaltungsort";

/**
 * Einrichtungsart: 12 terms; colours (light / dark mode) give the map its groups. The last term is
 * the one the events with their own place carry (setting `eventPlaceTermId`); no location has it.
 */
const typeOfInstitution: TermSpec[] = [
  {
    key: "begegnung",
    de: "Begegnungsstätten",
    en: "Community Places",
    color: "#E5007D",
    colorDark: "#9E0057",
  },
  {
    key: "bildung",
    de: "Einrichtungen der kulturellen Bildung",
    en: "Institution of cultural education",
    color: "#F39200",
    colorDark: "#A86500",
  },
  {
    key: "erinnerung",
    de: "Erinnerungsorte",
    en: "Memorials",
    color: "#6F6F6E",
    colorDark: "#3C3C3B",
  },
  {
    key: "kuenstler",
    de: "Freischaffende Künstler*innen",
    en: "Artists",
    color: "#951B81",
    colorDark: "#64125A",
  },
  {
    key: "kirchen",
    de: "Kirchen",
    en: "Churches",
    color: "#8B5A2B",
    colorDark: "#5C3B1C",
  },
  {
    key: "kultureinrichtungen",
    de: "Kultureinrichtungen",
    en: "Cultural Institutions",
    color: "#0069B4",
    colorDark: "#00447A",
  },
  {
    key: "kulturinitiativen",
    de: "Kulturinitiativen",
    en: "Cultural Initiatives",
    color: "#009EE3",
    colorDark: "#006A99",
  },
  {
    key: "kunst-stadtraum",
    de: "Kunst im Stadtraum",
    en: "Public Art",
    color: "#E30613",
    colorDark: "#99040D",
  },
  {
    key: "stiftungen",
    de: "Stiftungen",
    en: "Foundations",
    color: "#BE9E55",
    colorDark: "#80693A",
  },
  {
    key: "hochschulen",
    de: "Universitäten/ Hochschulen",
    en: "Universities",
    color: "#3AAA35",
    colorDark: "#267023",
  },
  {
    key: "kreativwirtschaft",
    de: "Unternehmen der Kreativwirtschaft",
    en: "Creative Industry",
    color: "#00A19A",
    colorDark: "#006B66",
  },
  {
    key: EVENT_PLACE_TERM_KEY,
    de: "Veranstaltungsort",
    en: "Event location",
    color: "#7A4FD6",
    colorDark: "#4F2F9A",
  },
];

const targetAudience: TermSpec[] = [
  { key: "familien", de: "Familien", en: "Families" },
  { key: "kinder", de: "Kinder/Jugendliche", en: "Children/Adolecents" },
  {
    key: "beeintraechtigung",
    de: "Menschen mit Beeinträchtigungen",
    en: "People with impairments",
  },
  { key: "migrantinnen", de: "Migrant*innen", en: "Migrants" },
  { key: "senioren", de: "Senior*innen", en: "Senior Citizens" },
];

const typeOfOrganisation: TermSpec[] = [
  { key: "frei", de: "Freier Träger", en: "Non-profit Institution" },
  { key: "oeffentlich", de: "Öffentlicher Träger", en: "Public Institution" },
  { key: "privat", de: "Privatwirtschaftlich", en: "Private Institution" },
];

/** Barrierefreiheit: icons are file names under the frontend's public/accessibility/; berlinDeKey = the feed's barrierefreiheit id. */
const accessibility: TermSpec[] = [
  {
    key: "rollstuhlgerecht",
    de: "Rollstuhlgerecht",
    en: "Wheelchair accessible",
    iconKey: "zugang_rollstuhlgerecht.png",
    berlinDeKey: "1",
  },
  {
    key: "wc-rollstuhlgerecht",
    de: "WC Rollstuhlgerecht",
    en: "WC wheelchair accessible",
    iconKey: "wc_rollstuhlgerecht.png",
    berlinDeKey: "2",
  },
  {
    key: "wc-geeignet",
    de: "WC für Rollstuhl geeignet",
    en: "WC suitable for wheelchair",
    iconKey: "wc_rollstuhlgeeignet.png",
  },
  {
    key: "wc-bedingt",
    de: "WC für Rollstuhl bedingt geeignet",
    en: "WC conditionally wheelchair accessible",
    iconKey: "wc_bedingt_rollstuhlgeeignet.png",
  },
  {
    key: "aufzug",
    de: "Aufzug rollstuhlgerecht",
    en: "Elevator wheelchair accessible",
    iconKey: "aufzug_rollstuhlgerecht.png",
    berlinDeKey: "4",
  },
  {
    key: "rollstuhl-geeignet",
    de: "Rollstuhl geeignet",
    en: "Wheelchair suitable",
    iconKey: "zugang_rollstuhlgeeignet.png",
  },
  {
    key: "nicht-rollstuhl",
    de: "Nicht rollstuhlgeeignet",
    en: "Not suitable for wheelchair",
    iconKey: "zugang_rollstuhlungeeignet.png",
    berlinDeKey: "5",
  },
  {
    key: "fahrrad",
    de: "Fahrradabstellplatz",
    en: "Bicycle parking",
    iconKey: "fahrradstellplatz.png",
    hasReducedVisibility: true,
  },
  {
    key: "parkplatz",
    de: "Ausgewiesener Behindertenparkplatz",
    en: "Designated handicapped parking space",
    iconKey: "parken_rollstuhlgeeignet.png",
    berlinDeKey: "6",
  },
];

/**
 * Veranstaltungsart: the two terms seeded so far plus one term per berlin.de category the seeded events
 * use, named and slugged as import.berlin.de.calendar.ts › registerEventCategories creates them
 * (one term per German name; an empty English name falls back to the German one).
 */
const ecatSlug = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/--+/g, "-")
    .replace(/^-+|-+$/g, "");

const eventType: TermSpec[] = (() => {
  const terms: TermSpec[] = [
    { key: "ausstellungen", de: "Ausstellungen", en: "Exhibitions" },
    { key: "lesung", de: "Lesung", en: "Lecture" },
  ];
  const seen = new Set(terms.map((t) => t.de));
  for (const [id, cat] of Object.entries(
    (eventData as any).kategorien as Record<string, { DE: string; EN: string }>
  )) {
    const de = cat.DE.trim();
    if (!de || seen.has(de)) continue;
    seen.add(de);
    const en = cat.EN.trim() || de;
    terms.push({
      key: `bde-${id}`,
      de,
      en,
      slug: { de: `ecat-${ecatSlug(de)}`, en: `ecat-en-${ecatSlug(en)}` },
    });
  }
  return terms;
})();

export const TAXONOMIES: TaxonomySpec[] = [
  {
    key: "typeOfInstitution",
    name: { de: "Einrichtungsart", en: "Type of Institution" },
    slug: { de: "einrichtungsart", en: "type" },
    modules: ["location"],
    hasColor: true,
    collectPrimaryTerm: true,
    multiTerm: true,
    terms: typeOfInstitution,
  },
  {
    key: "targetAudience",
    name: { de: "Angebote für", en: "Target Audience" },
    slug: { de: "angebote-fuer", en: "target-audience" },
    modules: ["location"],
    multiTerm: true,
    terms: targetAudience,
  },
  {
    key: "typeOfOrganisation",
    name: { de: "Trägerart", en: "Type of Organisation" },
    slug: { de: "traegerart", en: "type-of-organisation" },
    modules: ["location"],
    multiTerm: true,
    terms: typeOfOrganisation,
  },
  {
    key: "eventType",
    name: { de: "Veranstaltungsart", en: "Event Categories" },
    slug: { de: "veranstaltungsart", en: "event-categories" },
    modules: ["event"],
    multiTerm: true,
    terms: eventType,
  },
  {
    key: "accessibility",
    name: { de: "Barrierefreiheit", en: "Accessibility Information" },
    slug: { de: "barrierefreiheit", en: "accessibility-information" },
    modules: ["event", "location"],
    hasIcons: true,
    multiTerm: true,
    terms: accessibility,
  },
];
