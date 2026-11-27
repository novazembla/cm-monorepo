/**
 * Pages of the dev seed: the site pages (as the earlier dev seed named them), feature pages
 * ("Page: draft") and realistic content pages, 39 in total (2 pages of the admin list).
 * The site pages carry the slugs the public website links to from its navigation, footer and
 * home page, so a fresh seed has no dead links there.
 */
import { PublishStatus } from "@culturemap/core";

import { p } from "./lib.js";
import { HTML_SAMPLE, LONG_TITLE_SUFFIX } from "./data/texts.js";
import { createPage } from "./index.js";
import type { SeedContext } from "./index.js";

const DISTRICTS: [string, string][] = [
  [
    "Alt-Hohenschönhausen",
    "Zwischen Orankesee und Obersee liegen Villen, Plattenbauten und das Mies van der Rohe Haus.",
  ],
  [
    "Falkenberg",
    "Der kleinste Ortsteil des Bezirks ist ländlich geprägt; Felder und Pferdekoppeln reichen bis an die Stadtgrenze.",
  ],
  [
    "Fennpfuhl",
    "Rund um den Fennpfuhlpark entstand in den 1970er Jahren eines der ersten großen Neubaugebiete Ost-Berlins.",
  ],
  [
    "Friedrichsfelde",
    "Schloss Friedrichsfelde und der Tierpark machen den Ortsteil zu einem Ausflugsziel für die ganze Stadt.",
  ],
  [
    "Karlshorst",
    "Villen, Trabrennbahn und das Museum Berlin-Karlshorst erzählen von wechselvoller Geschichte.",
  ],
  [
    "Lichtenberg",
    "Das alte Zentrum mit Rathaus, Dorfkirche und Stadtpark ist heute ein lebendiger Kiez an der Frankfurter Allee.",
  ],
  [
    "Malchow",
    "Das Dorf Malchow mit Naturhof und Dorfteich ist eine grüne Insel im Norden des Bezirks.",
  ],
  [
    "Neu-Hohenschönhausen",
    "Das jüngste Großsiedlungsgebiet Berlins hat eine junge Kulturszene rund um den Prerower Platz.",
  ],
  [
    "Rummelsburg",
    "Am Ufer der Rummelsburger Bucht treffen Industriegeschichte und neue Wohnquartiere aufeinander.",
  ],
  [
    "Wartenberg",
    "Dörflicher Charakter und weite Felder: Wartenberg ist der Ortsteil der Landpartien.",
  ],
];

const CONTENT_PAGES: [string, string, string][] = [
  [
    "Förderprogramme",
    "Funding Programmes",
    "Übersicht der Förderprogramme des Bezirks für Kunst- und Kulturprojekte.",
  ],
  [
    "Presse",
    "Press",
    "Pressemitteilungen, Bildmaterial und Ansprechpartner*innen für Medienanfragen.",
  ],
  ["Kontakt", "Contact", "So erreichen Sie die Redaktion der Kulturkarte."],
  [
    "Barrierefreiheit dieser Website",
    "Accessibility of this Website",
    "Erklärung zur Barrierefreiheit nach dem Berliner Barrierefreiheitsgesetz.",
  ],
  [
    "Häufige Fragen",
    "Frequently Asked Questions",
    "Antworten auf die häufigsten Fragen zur Kulturkarte.",
  ],
  [
    "Mitmachen",
    "Get Involved",
    "Wie Sie Orte und Veranstaltungen vorschlagen können.",
  ],
  [
    "Partner*innen",
    "Partners",
    "Die Kulturkarte entsteht in Zusammenarbeit mit vielen Einrichtungen im Bezirk.",
  ],
  [
    "Newsletter",
    "Newsletter",
    "Einmal im Monat die wichtigsten Kulturtermine per E-Mail.",
  ],
  [
    "Open Call",
    "Open Call",
    "Ausschreibung für Kunstprojekte im öffentlichen Raum.",
  ],
  [
    "Lange Nacht der Bilder",
    "Long Night of Pictures",
    "Einmal im Jahr öffnen Ateliers und Galerien im ganzen Bezirk bis Mitternacht.",
  ],
  [
    "Kulturnetzwerk Lichtenberg",
    "Lichtenberg Culture Network",
    "Das Netzwerk verbindet Kultureinrichtungen, Initiativen und Künstler*innen.",
  ],
  [
    "Leichte Sprache",
    "Easy Language",
    "Informationen zur Kulturkarte in Leichter Sprache.",
  ],
  [
    "Kiezspaziergänge",
    "Neighbourhood Walks",
    "Geführte Spaziergänge zu Kunst und Geschichte im Bezirk.",
  ],
];

export async function seedPages(
  ctx: SeedContext
): Promise<{ id: number; title: { de: string; en: string } }> {
  const { users } = ctx;
  const editor = users.editor.id;

  // site pages (names as in the earlier dev seed); the slugs are the ones the website links to
  const mission = await createPage(ctx, {
    key: "kultur",
    title: { de: "Kultur in Lichtenberg", en: "Culture Map Project" },
    slug: { de: "kultur-in-lichtenberg", en: "culture-map-project" },
    intro: {
      de: p(
        "Die Kulturkarte zeigt die kulturelle Vielfalt im Bezirk Lichtenberg."
      ),
      en: p(
        "The culture map shows the cultural diversity of the Lichtenberg district."
      ),
    },
    content: {
      de: p(
        "Über 100 Orte, Veranstaltungen aus dem Berliner Veranstaltungskalender und thematische Touren laden ein, den Bezirk neu zu entdecken.",
        "Die Karte wird vom Kulturamt gepflegt; Kultureinrichtungen und Initiativen können eigene Einträge vorschlagen."
      ),
      en: p(
        "More than 100 venues, events from the Berlin events calendar and themed tours invite you to rediscover the district.",
        "The map is maintained by the culture office; institutions and initiatives can suggest their own entries."
      ),
    },
    metaDesc: {
      de: "Über das Projekt Kulturkarte Lichtenberg.",
      en: "About the Lichtenberg culture map project.",
    },
    ownerId: editor,
    heroPhoto: 30,
  });
  await createPage(ctx, {
    key: "nutzung",
    title: { de: "Nutzungshinweise", en: "How to use" },
    slug: { de: "nutzungshinweise", en: "usage-guidance" },
    intro: { de: p("So funktioniert die Karte."), en: p("How the map works.") },
    content: {
      de: p(
        "Filtern Sie nach Einrichtungsart, Zielgruppe oder Barrierefreiheit. Ein Klick auf einen Punkt zeigt Details."
      ),
      en: p(
        "Filter by type of institution, target audience or accessibility. Click a point to see details."
      ),
    },
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "impressum",
    title: { de: "Impressum", en: "Imprint" },
    slug: { de: "impressum", en: "imprint" },
    content: {
      de: p(
        "Bezirksamt Lichtenberg von Berlin, Kulturamt, Möllendorffstraße 6, 10367 Berlin (Beispieldaten)."
      ),
      en: p(
        "Lichtenberg District Office, Culture Office, Möllendorffstraße 6, 10367 Berlin (sample data)."
      ),
    },
    ownerId: users.administrator.id,
  });
  await createPage(ctx, {
    key: "ueber",
    title: { de: "Über uns", en: "About Us" },
    content: {
      de: p(
        "Die Redaktion besteht aus Mitarbeiter*innen des Kulturamts und ehrenamtlichen Kiezreporter*innen."
      ),
      en: p(
        "The editorial team consists of culture office staff and volunteer neighbourhood reporters."
      ),
    },
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "datenschutz",
    title: { de: "Datenschutz", en: "Privacy information" },
    slug: { de: "datenschutzinformation", en: "privacy-information" },
    content: {
      de: p(
        "Diese Website speichert keine personenbezogenen Daten ohne Ihre Einwilligung (Beispieltext)."
      ),
      en: p(
        "This website stores no personal data without your consent (sample text)."
      ),
    },
    ownerId: users.administrator.id,
  });
  await createPage(ctx, {
    key: "vorschlagen",
    title: { de: "Inhalte vorschlagen", en: "Suggest content" },
    slug: { de: "inhalte-vorschlagen", en: "suggest-content" },
    intro: {
      de: p("Sie kennen einen Ort oder eine Veranstaltung, die fehlt?"),
      en: p("Do you know a venue or an event that is missing?"),
    },
    content: {
      de: p(
        "Schlagen Sie über die beiden Formulare einen Ort oder eine Veranstaltung vor. Die Redaktion prüft jeden Vorschlag vor der Veröffentlichung."
      ),
      en: p(
        "Use the two forms to suggest a venue or an event. The editorial team checks every suggestion before it is published."
      ),
    },
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "ueber-karte",
    title: { de: "Über die Kulturkarte", en: "About the Culture Map" },
    slug: { de: "ueber-die-kulturkarte", en: "about-the-culture-map" },
    content: {
      de: p(
        "Die Kulturkarte ist ein Angebot des Kulturamts Lichtenberg. Sie verzeichnet Kulturorte, Veranstaltungen und Touren im Bezirk."
      ),
      en: p(
        "The culture map is a service of the Lichtenberg culture office. It lists cultural venues, events and tours in the district."
      ),
    },
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "barrierefreiheit",
    title: { de: "Barrierefreiheit", en: "Accessibility information" },
    slug: { de: "barrierefreiheit", en: "accessibility-information" },
    content: {
      de: p(
        "Viele Orte geben an, wie barrierefrei sie zugänglich sind. Auf der Karte können Sie danach filtern (Beispieltext)."
      ),
      en: p(
        "Many venues state how accessible they are. You can filter the map by these details (sample text)."
      ),
    },
    ownerId: users.administrator.id,
  });
  await createPage(ctx, {
    key: "einbinden",
    title: { de: "Orte einbinden", en: "Embed locations" },
    slug: { de: "orte-einbinden", en: "embed-locations" },
    content: {
      de: p(
        "Erzeugen Sie einen Code, um ausgewählte Orte der Kulturkarte auf Ihrer eigenen Website einzubinden."
      ),
      en: p(
        "Generate a code to embed selected venues of the culture map on your own website."
      ),
    },
    ownerId: editor,
  });

  // feature pages
  const t = (label: string) => ({
    de: `Page: ${label} (DE)`,
    en: `Page: ${label} (EN)`,
  });
  const body = (label: string) => ({
    de: p(`Diese Seite zeigt: ${label}.`),
    en: p(`This page shows: ${label}.`),
  });
  await createPage(ctx, {
    key: "f-published",
    title: t("published"),
    content: body("published"),
    ownerId: editor,
    heroPhoto: 28,
  });
  await createPage(ctx, {
    key: "f-draft",
    title: t("draft"),
    content: body("draft"),
    status: PublishStatus.DRAFT,
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "f-forReview",
    title: t("for review"),
    content: body("for review"),
    status: PublishStatus.FORREVIEW,
    ownerId: users.contributor.id,
  });
  await createPage(ctx, {
    key: "f-trashed",
    title: t("trashed"),
    content: body("trashed"),
    status: PublishStatus.TRASHED,
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "f-html",
    title: t("HTML content"),
    intro: {
      de: p("Alle Formatierungen des Editors."),
      en: p("Every format of the editor."),
    },
    content: HTML_SAMPLE,
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "f-deOnly",
    title: { de: "Page: DE only (DE)", en: "" },
    content: { de: p("Nur auf Deutsch."), en: "" },
    ownerId: editor,
  });
  await createPage(ctx, {
    key: "f-long",
    title: {
      de: `Page: long${LONG_TITLE_SUFFIX} (DE)`,
      en: `Page: long${LONG_TITLE_SUFFIX} (EN)`,
    },
    content: {
      de: Array.from(
        { length: 12 },
        (_, i) =>
          `<h2>Abschnitt ${i + 1}</h2>${p(
            DISTRICTS.map((d) => d[1]).join(" ")
          )}`
      ).join(""),
      en: Array.from(
        { length: 12 },
        (_, i) =>
          `<h2>Section ${i + 1}</h2>${p(
            "A long page to test scrolling, anchors and the editor with a lot of content. ".repeat(
              12
            )
          )}`
      ).join(""),
    },
    ownerId: editor,
  });

  // realistic content pages
  for (const [i, [name, text]] of DISTRICTS.entries())
    await createPage(ctx, {
      key: `district-${i}`,
      title: {
        de: `Kiezporträt ${name}`,
        en: `Neighbourhood Portrait ${name}`,
      },
      intro: {
        de: p(text),
        en: p(
          `A portrait of ${name}, one of the neighbourhoods of Lichtenberg.`
        ),
      },
      content: {
        de: p(text, "Kulturorte, Geschichte und Tipps für einen Spaziergang."),
        en: p(`Cultural venues, history and tips for a walk through ${name}.`),
      },
      ownerId: i % 3 === 0 ? users.u13.id : editor,
      status: i === 9 ? PublishStatus.DRAFT : PublishStatus.PUBLISHED,
      heroPhoto: i % 2 === 0 ? 17 + i : undefined,
    });
  for (const [i, [de, en, text]] of CONTENT_PAGES.entries())
    await createPage(ctx, {
      key: `content-${i}`,
      title: { de, en },
      intro: { de: p(text), en: "" },
      content: {
        de: p(text, "Weitere Informationen folgen."),
        en: p(`${en}: more information will follow.`),
      },
      ownerId: i % 4 === 0 ? users.u14.id : editor,
    });

  return mission;
}
