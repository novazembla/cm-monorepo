/**
 * Text building blocks of the dev seed (German / English), so the realistic records read like
 * real entries rather than lorem ipsum. `{name}` is replaced with the record's name.
 */
import type { InstitutionKey } from "./locations.js";

type Bi = { de: string; en: string };

export const DESCRIPTIONS: Record<InstitutionKey, Bi[]> = {
  begegnung: [
    {
      de: "{name} ist ein offener Treffpunkt für die Nachbarschaft. Hier wird gemeinsam gekocht, gespielt und diskutiert – ohne Anmeldung und ohne Eintritt.",
      en: "{name} is an open meeting place for the neighbourhood. People cook, play and talk together here – no registration, no entry fee.",
    },
    {
      de: "Im {name} kommen Menschen aus dem Kiez zusammen: beim Erzählcafé, beim Repair-Café oder bei der Sprechstunde der Mieterberatung.",
      en: "At {name} people from the neighbourhood come together: at the storytelling café, the repair café or the tenants' advice hour.",
    },
  ],
  bildung: [
    {
      de: "{name} bietet Kurse und Workshops für alle Altersgruppen an. Die Angebote finden in kleinen Gruppen statt und sind teilweise kostenfrei.",
      en: "{name} offers courses and workshops for all age groups. Groups are small and some courses are free of charge.",
    },
    {
      de: "Lernen mit Kopf, Herz und Hand: {name} vermittelt kulturelle Bildung in Zusammenarbeit mit Schulen und Kitas aus dem Bezirk.",
      en: "Learning with head, heart and hands: {name} teaches culture together with schools and day-care centres in the district.",
    },
  ],
  erinnerung: [
    {
      de: "{name} erinnert an die Geschichte des Ortes. Führungen für Gruppen und Schulklassen sind nach Absprache möglich.",
      en: "{name} commemorates the history of the site. Guided tours for groups and school classes can be arranged.",
    },
    {
      de: "Am {name} wird Geschichte sichtbar. Informationstafeln in deutscher und englischer Sprache erläutern die Hintergründe.",
      en: "History becomes visible at {name}. Information boards in German and English explain the background.",
    },
  ],
  kuenstler: [
    {
      de: "In den Räumen von {name} arbeiten Künstler*innen aus Malerei, Grafik und Bildhauerei. Einmal im Jahr öffnen die Ateliers für Besucher*innen.",
      en: "Artists working in painting, printmaking and sculpture share the rooms of {name}. Once a year the studios open to visitors.",
    },
    {
      de: "{name} ist Werkstatt und Ausstellungsraum zugleich. Besuche sind nach Vereinbarung möglich.",
      en: "{name} is a workshop and an exhibition space at the same time. Visits by appointment.",
    },
  ],
  kirchen: [
    {
      de: "{name} ist Gotteshaus und Kulturort. Neben den Gottesdiensten finden hier Konzerte, Lesungen und Ausstellungen statt.",
      en: "{name} is a place of worship and of culture. Besides services it hosts concerts, readings and exhibitions.",
    },
    {
      de: "Die Gemeinde von {name} lädt regelmäßig zu Orgelmusik und offenen Kirchenführungen ein.",
      en: "The congregation of {name} regularly invites to organ music and open church tours.",
    },
  ],
  kultureinrichtungen: [
    {
      de: "{name} zeigt wechselnde Ausstellungen und ein vielfältiges Veranstaltungsprogramm mit Konzerten, Theater und Lesungen.",
      en: "{name} presents changing exhibitions and a varied programme of concerts, theatre and readings.",
    },
    {
      de: "Seit vielen Jahren gehört {name} zu den festen Adressen der Lichtenberger Kulturlandschaft.",
      en: "For many years {name} has been one of the established addresses of Lichtenberg's cultural scene.",
    },
  ],
  kulturinitiativen: [
    {
      de: "{name} ist eine ehrenamtliche Initiative, die Kultur in den Kiez bringt – mit Hoffesten, Lesungen und Kinoabenden im Freien.",
      en: "{name} is a volunteer initiative bringing culture to the neighbourhood – with courtyard festivals, readings and open-air cinema.",
    },
    {
      de: "Bei {name} kann jede*r mitmachen. Die Gruppe trifft sich jeden zweiten Dienstag im Monat.",
      en: "Everyone is welcome to join {name}. The group meets every second Tuesday of the month.",
    },
  ],
  "kunst-stadtraum": [
    {
      de: "{name} ist frei zugänglich und gehört zur Sammlung der Kunst im öffentlichen Raum des Bezirks.",
      en: "{name} is freely accessible and part of the district's collection of art in public space.",
    },
    {
      de: "Das Werk {name} entstand im Rahmen eines Wettbewerbs und prägt seitdem das Straßenbild.",
      en: "The work {name} was created as part of a competition and has shaped the streetscape ever since.",
    },
  ],
  stiftungen: [
    {
      de: "{name} fördert Kunst- und Kulturprojekte im Bezirk. Anträge können zweimal im Jahr gestellt werden.",
      en: "{name} funds art and culture projects in the district. Applications can be submitted twice a year.",
    },
  ],
  hochschulen: [
    {
      de: "{name} öffnet sich mit Vorträgen, Ausstellungen und einer Kinderuni für die Nachbarschaft.",
      en: "{name} opens up to the neighbourhood with lectures, exhibitions and a children's university.",
    },
  ],
  kreativwirtschaft: [
    {
      de: "{name} arbeitet für Kulturinstitutionen, Vereine und Unternehmen aus der Region.",
      en: "{name} works for cultural institutions, associations and businesses from the region.",
    },
    {
      de: "Bei {name} entstehen Gestaltung, Fotografie und Medienproduktionen – vom Plakat bis zum Podcast.",
      en: "{name} produces design, photography and media – from posters to podcasts.",
    },
  ],
};

export const OFFERS: Record<InstitutionKey, Bi> = {
  begegnung: {
    de: "Nachbarschaftscafé, Beratung, Raumvermietung für Familienfeiern",
    en: "Neighbourhood café, advice, rooms to rent for family celebrations",
  },
  bildung: {
    de: "Kurse, Ferienworkshops, Angebote für Schulklassen",
    en: "Courses, holiday workshops, programmes for school classes",
  },
  erinnerung: {
    de: "Führungen, Bildungsmaterial, Zeitzeugengespräche",
    en: "Guided tours, educational material, talks with contemporary witnesses",
  },
  kuenstler: {
    de: "Offene Ateliers, Auftragsarbeiten, Workshops",
    en: "Open studios, commissions, workshops",
  },
  kirchen: {
    de: "Konzerte, Kirchenführungen, offene Kirche",
    en: "Concerts, church tours, open church",
  },
  kultureinrichtungen: {
    de: "Ausstellungen, Konzerte, Theater, Lesungen",
    en: "Exhibitions, concerts, theatre, readings",
  },
  kulturinitiativen: {
    de: "Hoffeste, Kino im Freien, Mitmachaktionen",
    en: "Courtyard festivals, open-air cinema, community activities",
  },
  "kunst-stadtraum": {
    de: "Frei zugänglich, Erläuterungstafel vor Ort",
    en: "Freely accessible, information board on site",
  },
  stiftungen: {
    de: "Projektförderung, Stipendien, Beratung",
    en: "Project funding, grants, advice",
  },
  hochschulen: {
    de: "Öffentliche Vorträge, Kinderuni, Bibliothek",
    en: "Public lectures, children's university, library",
  },
  kreativwirtschaft: {
    de: "Gestaltung, Fotografie, Medienproduktion",
    en: "Design, photography, media production",
  },
};

/** Accessibility information text per Barrierefreiheit term key (combined in term order). */
export const ACCESSIBILITY_TEXT: Record<string, Bi> = {
  rollstuhlgerecht: {
    de: "Der Eingang ist stufenlos erreichbar, alle Türen sind mindestens 90 cm breit.",
    en: "The entrance has no steps; all doors are at least 90 cm wide.",
  },
  "wc-rollstuhlgerecht": {
    de: "Ein rollstuhlgerechtes WC befindet sich im Erdgeschoss.",
    en: "A wheelchair-accessible toilet is on the ground floor.",
  },
  "wc-geeignet": {
    de: "Das WC ist für Rollstuhlnutzer*innen geeignet (Bewegungsfläche 120 × 120 cm).",
    en: "The toilet is suitable for wheelchair users (turning space 120 × 120 cm).",
  },
  "wc-bedingt": {
    de: "Das WC ist nur bedingt für Rollstühle geeignet (Türbreite 75 cm).",
    en: "The toilet is only partly suitable for wheelchairs (door width 75 cm).",
  },
  aufzug: {
    de: "Ein Aufzug (Kabine 110 × 140 cm) erschließt alle Etagen.",
    en: "A lift (cabin 110 × 140 cm) serves all floors.",
  },
  "rollstuhl-geeignet": {
    de: "Eine Rampe mit 6 % Steigung führt zum Seiteneingang.",
    en: "A ramp with a 6 % gradient leads to the side entrance.",
  },
  "nicht-rollstuhl": {
    de: "Der Zugang ist nur über eine Treppe mit fünf Stufen möglich.",
    en: "Access is only via a staircase with five steps.",
  },
  fahrrad: {
    de: "Fahrradbügel stehen direkt vor dem Haus.",
    en: "Bicycle stands are right in front of the building.",
  },
  parkplatz: {
    de: "Ein ausgewiesener Behindertenparkplatz befindet sich 20 m vom Eingang entfernt.",
    en: "A designated disabled parking space is 20 m from the entrance.",
  },
};

/** Optional extra sentences for locations that have accessibility text but whose terms say little. */
export const ACCESSIBILITY_EXTRA: Bi[] = [
  {
    de: "Eine induktive Höranlage ist im Veranstaltungssaal vorhanden.",
    en: "An induction loop is available in the event hall.",
  },
  { de: "Assistenzhunde sind willkommen.", en: "Assistance dogs are welcome." },
  {
    de: "Bei Fragen zur Barrierefreiheit rufen Sie uns gern vorher an.",
    en: "If you have questions about accessibility, please call us in advance.",
  },
];

export const META_DESC: Bi = {
  de: "{name} in Berlin-Lichtenberg: Adresse, Angebote und Veranstaltungen.",
  en: "{name} in Berlin-Lichtenberg: address, offers and events.",
};

/** Sample HTML with every tag the admin's rich-text editor produces (headings, lists, links, emphasis). */
export const HTML_SAMPLE: Bi = {
  de:
    "<h2>Über uns</h2><p>Wir sind ein <strong>gemeinnütziger Verein</strong> mit <em>über 30 Jahren</em> Erfahrung in der Kulturarbeit.</p>" +
    "<h3>Unsere Angebote</h3><ul><li>Offene Werkstatt</li><li>Lesungen</li><li>Konzerte im Hof</li></ul>" +
    "<ol><li>Anmelden</li><li>Vorbeikommen</li><li>Mitmachen</li></ol>" +
    '<p>Mehr auf <a href="https://example.org/kiez" target="_blank" rel="noopener">unserer Website</a>.</p>' +
    "<blockquote>„Kultur gehört allen.“</blockquote><p>Zeile eins<br>Zeile zwei</p>",
  en:
    "<h2>About us</h2><p>We are a <strong>non-profit association</strong> with <em>more than 30 years</em> of experience in cultural work.</p>" +
    "<h3>What we offer</h3><ul><li>Open workshop</li><li>Readings</li><li>Courtyard concerts</li></ul>" +
    "<ol><li>Register</li><li>Drop by</li><li>Join in</li></ol>" +
    '<p>More on <a href="https://example.org/kiez" target="_blank" rel="noopener">our website</a>.</p>' +
    "<blockquote>“Culture belongs to everyone.”</blockquote><p>Line one<br>Line two</p>",
};

export const LONG_TITLE_SUFFIX =
  " – ein sehr langer Titel, der zeigt, wie Listen, Karten, Formulare und Detailseiten mit Überlänge umgehen, ohne dass Layout oder Umbruch kaputtgehen, auch wenn niemand so etwas freiwillig eingibt";

export const fill = (text: string, name: string) =>
  text.replace(/\{name\}/g, name);
