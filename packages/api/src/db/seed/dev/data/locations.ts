/**
 * Location content of the dev seed (pure data: no imports, so scripts/seed/geocode-locations.ts can load it).
 *
 * - VENUES: profiles for the berlin.de venues of assets/berlin-de-events.json (key = berlin.de venue id,
 *   stored as Location.eventLocationId so imported events link to them as the import does).
 * - FILLERS: realistic locations in clusters (map grouping) and single points across the district.
 * - FEATURES: locations whose title names what they show ("Location: complete"; the seed puts "AAA " before it so the website's A–Z list shows them first).
 *
 * Addresses are real Lichtenberg streets; their coordinates come from assets/coordinates.json
 * (written once by scripts/seed/geocode-locations.ts). Term keys refer to data/taxonomies.ts.
 */

export type InstitutionKey =
  | "begegnung"
  | "bildung"
  | "erinnerung"
  | "kuenstler"
  | "kirchen"
  | "kultureinrichtungen"
  | "kulturinitiativen"
  | "kunst-stadtraum"
  | "stiftungen"
  | "hochschulen"
  | "kreativwirtschaft";

export type Street = { street: string; number: string; postCode?: string };

export type LocationGroups = {
  /** Einrichtungsart terms; the first one is the primary term (map colour group). */
  institution: InstitutionKey[];
  audience?: string[];
  organisation?: string;
  accessibility?: string[];
};

export type FillerLocation = LocationGroups & {
  name: { de: string; en: string };
  address: Street;
  cluster:
    | "weitlingkiez"
    | "frankfurter-allee"
    | "parkaue"
    | "tierpark"
    | "single";
  /** status other than PUBLISHED */
  status?: "draft" | "forReview";
  /** index into assets/images/manifest.json, used as hero image */
  photo?: number;
};

export type VenueProfile = LocationGroups & { en?: string; photo?: number };

/** Profiles of the berlin.de venues (venue id -> groups). Names and addresses come from the dump. */
export const VENUES: Record<string, VenueProfile> = {
  "18489": {
    institution: ["begegnung"],
    organisation: "oeffentlich",
    audience: ["senioren", "familien"],
    accessibility: ["rollstuhlgerecht", "aufzug"],
    en: "Lichtenberg Town Hall",
  },
  "44164": {
    institution: ["begegnung", "kultureinrichtungen"],
    organisation: "oeffentlich",
    accessibility: ["rollstuhlgerecht"],
    en: "Lichtenberg Town Hall, Council Chamber",
  },
  "41130": {
    institution: ["kultureinrichtungen", "kreativwirtschaft"],
    organisation: "oeffentlich",
    en: "Ratskeller – Gallery of Contemporary Art",
  },
  "37051": {
    institution: ["kultureinrichtungen", "erinnerung"],
    organisation: "oeffentlich",
    audience: ["familien", "kinder"],
    accessibility: ["rollstuhlgerecht", "wc-rollstuhlgerecht"],
    en: "Museum Lichtenberg in the Stadthaus",
    photo: 29,
  },
  "37797": {
    institution: ["bildung", "kuenstler"],
    organisation: "frei",
    audience: ["kinder"],
    en: "Studio for Fine Arts",
  },
  "38116": {
    institution: ["bildung"],
    organisation: "oeffentlich",
    audience: ["familien", "kinder", "senioren"],
    accessibility: ["rollstuhlgerecht", "aufzug", "wc-rollstuhlgerecht"],
    en: "Anton Saefkow Library",
  },
  "38117": {
    institution: ["bildung"],
    organisation: "oeffentlich",
    audience: ["familien", "kinder"],
    accessibility: ["rollstuhlgerecht", "wc-geeignet"],
    en: "Egon Erwin Kisch Library",
  },
  "38118": {
    institution: ["bildung"],
    organisation: "oeffentlich",
    audience: ["kinder", "senioren"],
    accessibility: ["rollstuhl-geeignet"],
    en: "Bodo Uhse Library",
  },
  "36866": {
    institution: ["bildung"],
    organisation: "oeffentlich",
    audience: ["familien", "kinder", "migrantinnen"],
    accessibility: ["rollstuhlgerecht", "aufzug"],
    en: "Anna Seghers Library in the Linden-Center",
  },
  "38615": {
    institution: ["kultureinrichtungen", "erinnerung"],
    organisation: "oeffentlich",
    accessibility: ["nicht-rollstuhl"],
    en: "Mies van der Rohe House",
  },
  "40054": {
    institution: ["kultureinrichtungen"],
    organisation: "oeffentlich",
    en: "Max Taut Hall",
  },
  "40491": {
    institution: ["erinnerung"],
    organisation: "oeffentlich",
    en: "Friedrichsfelde Central Cemetery, Funeral Hall",
  },
  "40517": {
    institution: ["kuenstler", "kreativwirtschaft"],
    organisation: "frei",
    en: "BLO Studios",
  },
  "18947": {
    institution: ["kultureinrichtungen"],
    organisation: "oeffentlich",
    accessibility: ["rollstuhlgerecht"],
    en: "Kulturhaus Karlshorst, Great Hall",
  },
  "41413": {
    institution: ["kultureinrichtungen"],
    organisation: "oeffentlich",
    en: "Kulturhaus Karlshorst, Hall",
  },
  "41523": {
    institution: ["kultureinrichtungen"],
    organisation: "oeffentlich",
    en: "Kulturhaus Karlshorst, Studio Stage",
  },
  "42652": {
    institution: ["kultureinrichtungen", "begegnung"],
    organisation: "oeffentlich",
    audience: ["familien", "senioren"],
    accessibility: [
      "rollstuhlgerecht",
      "wc-rollstuhlgerecht",
      "aufzug",
      "parkplatz",
    ],
    en: "Kulturhaus Karlshorst",
  },
  "44890": {
    institution: ["begegnung"],
    organisation: "privat",
    audience: ["familien", "kinder"],
    en: "Orankesee Lido",
  },
  "45154": {
    institution: ["begegnung"],
    organisation: "frei",
    audience: ["beeintraechtigung"],
    accessibility: ["rollstuhlgerecht", "aufzug"],
    en: "Betreuungswerk Berlin – KBW",
  },
  "49107": {
    institution: ["erinnerung", "kultureinrichtungen"],
    organisation: "oeffentlich",
    audience: ["kinder"],
    accessibility: ["rollstuhlgerecht", "aufzug"],
    en: "Museum Berlin-Karlshorst",
  },
  "50607": {
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
    en: "Line Junction (public art)",
  },
  "49928": {
    institution: ["begegnung"],
    organisation: "frei",
    audience: ["senioren"],
    accessibility: [
      "rollstuhlgerecht",
      "wc-rollstuhlgerecht",
      "aufzug",
      "parkplatz",
    ],
    en: "Café Klösnack",
  },
  "41554": {
    institution: ["begegnung"],
    organisation: "frei",
    audience: ["familien", "migrantinnen"],
    en: "Neighbourhood Centre Ostseeviertel",
  },
  "47373": {
    institution: ["kulturinitiativen", "begegnung"],
    organisation: "frei",
    audience: ["migrantinnen"],
    accessibility: ["rollstuhlgerecht"],
    en: "Association for Active Diversity",
  },
  "38595": {
    institution: ["kultureinrichtungen", "kuenstler"],
    organisation: "frei",
    en: "Studio im HOCHHAUS",
  },
  "51432": {
    institution: ["begegnung"],
    organisation: "frei",
    audience: ["familien", "kinder"],
    accessibility: ["rollstuhlgerecht"],
    en: "Leuchtturm Children's and Family Centre",
  },
  "51274": {
    institution: ["begegnung", "kulturinitiativen"],
    organisation: "oeffentlich",
    accessibility: ["rollstuhlgerecht"],
    en: "BENN Wartenberg",
  },
  "31086": {
    institution: ["bildung"],
    organisation: "oeffentlich",
    audience: ["kinder"],
    en: "Lichtenberg Youth Art School",
  },
};

export const FILLERS: FillerLocation[] = [
  // Weitlingkiez: dense, mixed colours
  {
    name: { de: "Galerie Weitling", en: "Weitling Gallery" },
    address: { street: "Weitlingstraße", number: "22" },
    cluster: "weitlingkiez",
    institution: ["kultureinrichtungen"],
    organisation: "privat",
  },
  {
    name: {
      de: "Kiezladen Weitlingkiez",
      en: "Weitlingkiez Neighbourhood Shop",
    },
    address: { street: "Weitlingstraße", number: "47" },
    cluster: "weitlingkiez",
    institution: ["begegnung"],
    organisation: "frei",
    audience: ["familien", "senioren"],
    accessibility: ["rollstuhl-geeignet"],
  },
  {
    name: { de: "Atelierhaus Lückstraße", en: "Lückstraße Studio House" },
    address: { street: "Lückstraße", number: "30" },
    cluster: "weitlingkiez",
    institution: ["kuenstler"],
    organisation: "privat",
  },
  {
    name: { de: "Tanzstudio Kaskel", en: "Kaskel Dance Studio" },
    address: { street: "Kaskelstraße", number: "18" },
    cluster: "weitlingkiez",
    institution: ["bildung"],
    organisation: "privat",
    audience: ["kinder"],
  },
  {
    name: {
      de: "Nachbarschaftscafé Nöldner",
      en: "Nöldner Neighbourhood Café",
    },
    address: { street: "Nöldnerstraße", number: "15" },
    cluster: "weitlingkiez",
    institution: ["begegnung"],
    organisation: "frei",
    audience: ["senioren", "migrantinnen"],
    accessibility: ["rollstuhlgerecht", "wc-geeignet"],
  },
  {
    name: {
      de: "Druckwerkstatt Türrschmidt",
      en: "Türrschmidt Print Workshop",
    },
    address: { street: "Türrschmidtstraße", number: "12" },
    cluster: "weitlingkiez",
    institution: ["kreativwirtschaft", "bildung"],
    organisation: "privat",
  },
  {
    name: {
      de: "Erlöserkirche Lichtenberg",
      en: "Church of the Redeemer, Lichtenberg",
    },
    address: { street: "Nöldnerstraße", number: "43" },
    cluster: "weitlingkiez",
    institution: ["kirchen"],
    organisation: "frei",
    accessibility: ["rollstuhl-geeignet"],
  },
  {
    name: {
      de: "Kulturverein Weitlingkiez",
      en: "Weitlingkiez Culture Association",
    },
    address: { street: "Weitlingstraße", number: "70" },
    cluster: "weitlingkiez",
    institution: ["kulturinitiativen"],
    organisation: "frei",
    audience: ["familien"],
    status: "forReview",
  },
  {
    name: {
      de: "Klavierschule am Bahnhof Lichtenberg",
      en: "Piano School at Lichtenberg Station",
    },
    address: { street: "Weitlingstraße", number: "10" },
    cluster: "weitlingkiez",
    institution: ["bildung"],
    organisation: "privat",
    audience: ["kinder", "senioren"],
  },
  {
    name: { de: "Fotostudio Margarete", en: "Margarete Photo Studio" },
    address: { street: "Margaretenstraße", number: "21", postCode: "10317" },
    cluster: "weitlingkiez",
    institution: ["kreativwirtschaft"],
    organisation: "privat",
  },
  {
    name: { de: "Lesecafé Wönnich", en: "Wönnich Reading Café" },
    address: { street: "Wönnichstraße", number: "30" },
    cluster: "weitlingkiez",
    institution: ["begegnung"],
    organisation: "privat",
    audience: ["senioren"],
    accessibility: ["rollstuhlgerecht"],
  },
  {
    name: {
      de: "Theatergruppe Lückenfüller",
      en: "Lückenfüller Theatre Group",
    },
    address: { street: "Lückstraße", number: "58" },
    cluster: "weitlingkiez",
    institution: ["kulturinitiativen"],
    organisation: "frei",
    audience: ["kinder"],
    status: "draft",
  },
  {
    name: { de: "Keramikwerkstatt Kaskel", en: "Kaskel Ceramics Workshop" },
    address: { street: "Kaskelstraße", number: "41" },
    cluster: "weitlingkiez",
    institution: ["kuenstler", "bildung"],
    organisation: "privat",
  },
  {
    name: { de: "Wandbild Weitlingstraße", en: "Weitlingstraße Mural" },
    address: { street: "Weitlingstraße", number: "59" },
    cluster: "weitlingkiez",
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
    photo: 3,
  },

  // Frankfurter Allee / Rathaus: dense, mixed colours (the Rathaus venues and two libraries join it)
  {
    name: { de: "Stasi-Museum", en: "Stasi Museum" },
    address: { street: "Ruschestraße", number: "103" },
    cluster: "frankfurter-allee",
    institution: ["erinnerung", "kultureinrichtungen"],
    organisation: "frei",
    audience: ["kinder"],
    accessibility: ["rollstuhlgerecht", "aufzug", "wc-rollstuhlgerecht"],
  },
  {
    name: { de: "Kunstraum Möllendorff", en: "Möllendorff Art Space" },
    address: { street: "Möllendorffstraße", number: "48" },
    cluster: "frankfurter-allee",
    institution: ["kultureinrichtungen"],
    organisation: "frei",
  },
  {
    name: { de: "Jugendclub Magdalena", en: "Magdalena Youth Club" },
    address: { street: "Magdalenenstraße", number: "19" },
    cluster: "frankfurter-allee",
    institution: ["begegnung"],
    organisation: "oeffentlich",
    audience: ["kinder"],
  },
  {
    name: {
      de: "Stiftung Kiezkultur Lichtenberg",
      en: "Lichtenberg Neighbourhood Culture Foundation",
    },
    address: { street: "Frankfurter Allee", number: "172" },
    cluster: "frankfurter-allee",
    institution: ["stiftungen"],
    organisation: "frei",
  },
  {
    name: { de: "Agentur Ostlicht", en: "Ostlicht Agency" },
    address: { street: "Frankfurter Allee", number: "184" },
    cluster: "frankfurter-allee",
    institution: ["kreativwirtschaft"],
    organisation: "privat",
  },
  {
    name: { de: "Gotlinde-Galerie", en: "Gotlinde Gallery" },
    address: { street: "Gotlindestraße", number: "37" },
    cluster: "frankfurter-allee",
    institution: ["kultureinrichtungen", "kreativwirtschaft"],
    organisation: "privat",
    status: "draft",
  },
  {
    name: { de: "Chor Lichtenberg", en: "Lichtenberg Choir" },
    address: { street: "Normannenstraße", number: "1" },
    cluster: "frankfurter-allee",
    institution: ["kulturinitiativen"],
    organisation: "frei",
    audience: ["senioren"],
  },
  {
    name: { de: "Tonstudio Allee", en: "Allee Recording Studio" },
    address: { street: "Frankfurter Allee", number: "135" },
    cluster: "frankfurter-allee",
    institution: ["kreativwirtschaft"],
    organisation: "privat",
  },
  {
    name: { de: "Atelier Siegfried", en: "Siegfried Studio" },
    address: { street: "Siegfriedstraße", number: "10", postCode: "10365" },
    cluster: "frankfurter-allee",
    institution: ["kuenstler"],
    organisation: "privat",
  },
  {
    name: {
      de: "Kreativwerkstatt Möllendorff",
      en: "Möllendorff Creative Workshop",
    },
    address: { street: "Möllendorffstraße", number: "20" },
    cluster: "frankfurter-allee",
    institution: ["bildung"],
    organisation: "frei",
    audience: ["kinder", "familien"],
    accessibility: ["rollstuhlgerecht"],
  },

  // Parkaue / Stadtpark: one colour only (Kunst im Stadtraum)
  {
    name: { de: "Skulptur „Oskar“", en: "Sculpture “Oskar”" },
    address: { street: "Fanningerstraße", number: "32" },
    cluster: "parkaue",
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
    photo: 11,
  },
  {
    name: {
      de: "Gedenkrelief Harro Schulze-Boysen",
      en: "Harro Schulze-Boysen Memorial Relief",
    },
    address: { street: "Schulze-Boysen-Straße", number: "12" },
    cluster: "parkaue",
    institution: ["kunst-stadtraum", "erinnerung"],
    organisation: "oeffentlich",
    photo: 15,
  },
  {
    name: {
      de: "Schmuckvase an der Mildred-Harnack-Schule",
      en: "Ornamental Vase at the Mildred Harnack School",
    },
    address: { street: "Schulze-Boysen-Straße", number: "18" },
    cluster: "parkaue",
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
    photo: 9,
  },
  {
    name: {
      de: "Graffitimauer im Stadtpark",
      en: "Graffiti Wall in the City Park",
    },
    address: { street: "Parkaue", number: "2" },
    cluster: "parkaue",
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
    photo: 8,
  },
  {
    name: { de: "Mosaik an der Parkaue", en: "Parkaue Mosaic" },
    address: { street: "Parkaue", number: "15" },
    cluster: "parkaue",
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
  },
  {
    name: { de: "Brunnen an der Parkaue", en: "Parkaue Fountain" },
    address: { street: "Parkaue", number: "25" },
    cluster: "parkaue",
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
    photo: 25,
  },

  // Tierpark / Friedrichsfelde
  {
    name: { de: "Schloss Friedrichsfelde", en: "Friedrichsfelde Palace" },
    address: { street: "Am Tierpark", number: "125" },
    cluster: "tierpark",
    institution: ["kultureinrichtungen", "erinnerung"],
    organisation: "oeffentlich",
    audience: ["familien"],
    accessibility: ["nicht-rollstuhl", "fahrrad"],
    photo: 33,
  },
  {
    name: {
      de: "Hochschule für Wirtschaft und Recht, Campus Lichtenberg",
      en: "Berlin School of Economics and Law, Lichtenberg Campus",
    },
    address: { street: "Alt-Friedrichsfelde", number: "60" },
    cluster: "tierpark",
    institution: ["hochschulen"],
    organisation: "oeffentlich",
    accessibility: ["rollstuhlgerecht", "aufzug", "wc-rollstuhlgerecht"],
  },
  {
    name: {
      de: "Kulturtreff Friedrichsfelde",
      en: "Friedrichsfelde Culture Meeting Point",
    },
    address: { street: "Alt-Friedrichsfelde", number: "1" },
    cluster: "tierpark",
    institution: ["begegnung"],
    organisation: "frei",
    audience: ["senioren", "familien"],
  },
  {
    name: {
      de: "Dorfkirche Friedrichsfelde",
      en: "Friedrichsfelde Village Church",
    },
    address: { street: "Am Tierpark", number: "28" },
    cluster: "tierpark",
    institution: ["kirchen"],
    organisation: "frei",
  },
  {
    name: { de: "Galerie am Tierpark", en: "Gallery at the Tierpark" },
    address: { street: "Am Tierpark", number: "50" },
    cluster: "tierpark",
    institution: ["kreativwirtschaft", "kultureinrichtungen"],
    organisation: "privat",
  },
  {
    name: {
      de: "Stiftung Tierparknachbarn",
      en: "Tierpark Neighbours Foundation",
    },
    address: { street: "Alt-Friedrichsfelde", number: "20" },
    cluster: "tierpark",
    institution: ["stiftungen"],
    organisation: "frei",
    audience: ["kinder"],
  },
  {
    name: {
      de: "Kunstschule Friedrichsfelde",
      en: "Friedrichsfelde Art School",
    },
    address: { street: "Volkradstraße", number: "10" },
    cluster: "tierpark",
    institution: ["bildung"],
    organisation: "frei",
    audience: ["kinder"],
    status: "forReview",
  },
  {
    name: {
      de: "Künstler*innenhof Friedrichsfelde",
      en: "Friedrichsfelde Artists' Yard",
    },
    address: { street: "Alt-Friedrichsfelde", number: "70" },
    cluster: "tierpark",
    institution: ["kuenstler"],
    organisation: "privat",
  },

  // single points across the district (north to south)
  {
    name: { de: "Naturhof Malchow", en: "Malchow Nature Farm" },
    address: { street: "Dorfstraße", number: "35", postCode: "13051" },
    cluster: "single",
    institution: ["bildung"],
    organisation: "frei",
    audience: ["kinder", "familien"],
    accessibility: ["fahrrad"],
  },
  {
    name: {
      de: "Taborkirche Hohenschönhausen",
      en: "Tabor Church Hohenschönhausen",
    },
    address: { street: "Hauptstraße", number: "56", postCode: "13055" },
    cluster: "single",
    institution: ["kirchen"],
    organisation: "frei",
  },
  {
    name: { de: "Kiezatelier Zingster", en: "Zingster Neighbourhood Studio" },
    address: { street: "Zingster Straße", number: "40" },
    cluster: "single",
    institution: ["kuenstler"],
    organisation: "frei",
  },
  {
    name: { de: "Kulturverein Fennpfuhl", en: "Fennpfuhl Culture Association" },
    address: { street: "Weißenseer Weg", number: "51" },
    cluster: "single",
    institution: ["kulturinitiativen"],
    organisation: "frei",
    audience: ["senioren"],
  },
  {
    name: { de: "Stiftung Fennpfuhl", en: "Fennpfuhl Foundation" },
    address: { street: "Paul-Junius-Straße", number: "70" },
    cluster: "single",
    institution: ["stiftungen", "kulturinitiativen"],
    organisation: "frei",
  },
  {
    name: { de: "Kreativhaus Storkower", en: "Storkower Creative House" },
    address: { street: "Storkower Straße", number: "207" },
    cluster: "single",
    institution: ["kreativwirtschaft"],
    organisation: "privat",
  },
  {
    name: { de: "Kunstpfad Herzberge", en: "Herzberge Art Trail" },
    address: { street: "Herzbergstraße", number: "79" },
    cluster: "single",
    institution: ["kunst-stadtraum"],
    organisation: "oeffentlich",
    photo: 1,
  },
  {
    name: { de: "Dorfkirche Lichtenberg", en: "Lichtenberg Village Church" },
    address: { street: "Loeperplatz", number: "1" },
    cluster: "single",
    institution: ["kirchen", "erinnerung"],
    organisation: "frei",
  },
  {
    name: { de: "St. Mauritius", en: "St. Mauritius Church" },
    address: { street: "Mauritiuskirchstraße", number: "4" },
    cluster: "single",
    institution: ["kirchen"],
    organisation: "frei",
    accessibility: ["rollstuhl-geeignet"],
  },
  {
    name: {
      de: "Kulturinitiative Rummelsburger Bucht",
      en: "Rummelsburg Bay Culture Initiative",
    },
    address: { street: "Hauptstraße", number: "8", postCode: "10317" },
    cluster: "single",
    institution: ["kulturinitiativen", "begegnung"],
    organisation: "frei",
    audience: ["familien"],
  },
  {
    name: {
      de: "Hochschule für Technik und Wirtschaft, Campus Treskowallee",
      en: "HTW Berlin, Treskowallee Campus",
    },
    address: { street: "Treskowallee", number: "8" },
    cluster: "single",
    institution: ["hochschulen"],
    organisation: "oeffentlich",
    accessibility: ["rollstuhlgerecht", "aufzug"],
  },
  {
    name: { de: "Galerie Karlshorst", en: "Karlshorst Gallery" },
    address: { street: "Treskowallee", number: "99" },
    cluster: "single",
    institution: ["kultureinrichtungen"],
    organisation: "privat",
  },
  {
    name: { de: "Atelier Ehrlich", en: "Ehrlich Studio" },
    address: { street: "Ehrlichstraße", number: "10" },
    cluster: "single",
    institution: ["kuenstler"],
    organisation: "privat",
    status: "draft",
  },
  {
    name: {
      de: "Katholische Hochschule für Sozialwesen",
      en: "Catholic University of Applied Social Sciences",
    },
    address: { street: "Köpenicker Allee", number: "39" },
    cluster: "single",
    institution: ["hochschulen", "bildung"],
    organisation: "frei",
    accessibility: [
      "rollstuhlgerecht",
      "aufzug",
      "wc-rollstuhlgerecht",
      "parkplatz",
    ],
  },
];

/** Feature locations: `title` is the feature; the seed writes "AAA Location: <title> (DE)" / "(EN)" (the prefix sorts them first in the website's list; slugs stay without it). */
export type FeatureKey =
  | "complete"
  | "minimal"
  | "draft"
  | "forReview"
  | "rejected"
  | "published"
  | "trashed"
  | "imported"
  | "importedWarnings"
  | "suggestion"
  | "deOnly"
  | "enOnly"
  | "longTitle"
  | "umlauts"
  | "html"
  | "visibleFromNextWeek"
  | "visibleUntilYesterday"
  | "usedByTourStop"
  | "manyEvents"
  | "ownPlaceHost"
  | "noCoordinates"
  | "sameAddressA"
  | "sameAddressB"
  | "nextToAnother"
  | "threeInstitutionTypes"
  | "noTerms"
  | "ownedByContributor"
  | "imageFailed"
  | "manyImages"
  | "edgeOfArea"
  | "twoParagraphs";

export type FeatureLocation = {
  key: FeatureKey;
  title: string;
  address?: Street;
};

export const FEATURES: FeatureLocation[] = [
  {
    key: "complete",
    title: "complete",
    address: { street: "Frankfurter Allee", number: "150" },
  },
  {
    key: "minimal",
    title: "minimal",
    address: { street: "Weitlingstraße", number: "35" },
  },
  {
    key: "draft",
    title: "draft",
    address: { street: "Lückstraße", number: "12" },
  },
  {
    key: "forReview",
    title: "for review",
    address: { street: "Möllendorffstraße", number: "64" },
  },
  {
    key: "rejected",
    title: "rejected",
    address: { street: "Normannenstraße", number: "5", postCode: "10367" },
  },
  {
    key: "published",
    title: "published",
    address: { street: "Alt-Friedrichsfelde", number: "40" },
  },
  {
    key: "trashed",
    title: "trashed",
    address: { street: "Kaskelstraße", number: "30" },
  },
  {
    key: "imported",
    title: "imported",
    address: { street: "Frankfurter Allee", number: "186", postCode: "10365" },
  },
  {
    key: "importedWarnings",
    title: "imported with warnings",
    address: { street: "Magdalenenstraße", number: "5" },
  },
  {
    key: "suggestion",
    title: "suggestion",
    address: { street: "Gotlindestraße", number: "15" },
  },
  {
    key: "deOnly",
    title: "DE only",
    address: { street: "Margaretenstraße", number: "10", postCode: "10317" },
  },
  {
    key: "enOnly",
    title: "EN only",
    address: { street: "Am Tierpark", number: "40" },
  },
  {
    key: "longTitle",
    title: "long title",
    address: { street: "Siegfriedstraße", number: "30" },
  },
  {
    key: "umlauts",
    title: "Umlaute äöü ÄÖÜ ß",
    address: { street: "Türrschmidtstraße", number: "30" },
  },
  {
    key: "html",
    title: "HTML description",
    address: { street: "Wönnichstraße", number: "10" },
  },
  {
    key: "visibleFromNextWeek",
    title: "visible from next week",
    address: { street: "Nöldnerstraße", number: "30" },
  },
  {
    key: "visibleUntilYesterday",
    title: "visible until yesterday",
    address: { street: "Parkaue", number: "35" },
  },
  {
    key: "usedByTourStop",
    title: "used by tour stop",
    address: { street: "Schulze-Boysen-Straße", number: "30" },
  },
  {
    key: "manyEvents",
    title: "many events",
    address: { street: "Frankfurter Allee", number: "190" },
  },
  {
    key: "ownPlaceHost",
    title: "hosts own-place events",
    address: { street: "Ruschestraße", number: "103", postCode: "10365" },
  },
  { key: "noCoordinates", title: "no coordinates" },
  {
    key: "sameAddressA",
    title: "same address A",
    address: { street: "Rummelsburger Straße", number: "3" },
  },
  {
    key: "sameAddressB",
    title: "same address B",
    address: { street: "Rummelsburger Straße", number: "3" },
  },
  { key: "nextToAnother", title: "next to another" },
  {
    key: "threeInstitutionTypes",
    title: "3 institution types",
    address: { street: "Ruschestraße", number: "60" },
  },
  {
    key: "noTerms",
    title: "no terms",
    address: { street: "Sewanstraße", number: "50" },
  },
  {
    key: "ownedByContributor",
    title: "owned by contributor",
    address: { street: "Weitlingstraße", number: "80" },
  },
  {
    key: "imageFailed",
    title: "image processing failed",
    address: { street: "Treskowallee", number: "50" },
  },
  {
    key: "manyImages",
    title: "many images",
    address: { street: "Fanningerstraße", number: "20" },
  },
  { key: "edgeOfArea", title: "edge of the area" },
  // a homepage highlight: its card text must keep the space between the two paragraphs.
  // Last, so the records before it keep their ids.
  {
    key: "twoParagraphs",
    title: "two paragraph description",
    address: { street: "Alt-Friedrichsfelde", number: "90" },
  },
];

/** Every address that needs coordinates, as the key of assets/coordinates.json. */
export const addressKey = (a: Street) =>
  `${a.street} ${a.number}${a.postCode ? `, ${a.postCode}` : ""}`;

/** @public Read by the hand-run scripts/seed/geocode-locations.ts, which the shipped-code analysis does not see. */
export const ALL_ADDRESSES: Street[] = [
  ...FILLERS.map((f) => f.address),
  ...FEATURES.flatMap((f) => (f.address ? [f.address] : [])),
];
