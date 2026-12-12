/**
 * Feature events of the dev seed: the title names what the event shows ("Event: 1 date (DE)").
 * The imported berlin.de events are written in index.ts › seedImportedEvents.
 */
import hash from "object-hash";
import { ImageStatus, PublishStatus } from "@culturemap/core";

import { addDays, berlin, dateRow, day, nextSaturday, p } from "./lib.js";
import type { DateRow } from "./lib.js";
import { HTML_SAMPLE, LONG_TITLE_SUFFIX } from "./data/texts.js";
import { createEvent } from "./index.js";
import type { SeedContext } from "./index.js";

const t = (label: string) => ({
  de: `Event: ${label} (DE)`,
  en: `Event: ${label} (EN)`,
});

const desc = (de: string, en: string) => ({ de: p(de), en: p(en) });

/** Locations a feature event is held at (realistic venues), spread over the map. */
const AT = {
  kulturhaus: "venue-42652",
  museum: "venue-37051",
  rathaus: "venue-18489",
  library: "venue-38117",
  schloss: "filler-30",
  manyEvents: "feature-manyEvents",
  ownPlaceHost: "feature-ownPlaceHost",
  complete: "feature-complete",
};

export async function seedEventFeatures(ctx: SeedContext) {
  const { users } = ctx;
  // the last photo of the gallery of "Location: complete": the complete event shows it too, so that
  // share mode meets an image another record uses
  const locationComplete = ctx.locations[AT.complete];
  if (!locationComplete)
    throw new Error("[dev-seed] the complete location is missing");
  const sharedPhoto = await ctx.prisma.image.findFirstOrThrow({
    where: { locations: { some: { id: locationComplete.id } } },
    orderBy: { orderNumber: "desc" },
  });
  const editor = users.editor.id;
  const genres = ["ausstellungen", "lesung", "bde-5", "bde-42", "bde-3"];
  const genre = (i: number) => [genres[i % genres.length]];
  const sat = nextSaturday();

  // events that also go to "Location: many events" (15 of them)
  const many: string[] = [];
  const at = (key: string, extra: string[] = []) => {
    if (many.length < 15) {
      many.push(key);
      return [AT.manyEvents, ...extra];
    }
    return extra;
  };

  // events with their own place (switch, point, full address): they are points on the map
  const ownPlace = (
    street1: string,
    houseNumber: string,
    postCode: string,
    lat: number,
    lng: number
  ) => ({
    hasOwnPlace: true,
    lat,
    lng,
    fullAddress: { street1, houseNumber, postCode, city: "Berlin" },
  });

  const plain = async (
    key: string,
    label: string,
    dates: DateRow[],
    o: Partial<Parameters<typeof createEvent>[1]> = {},
    i = 0
  ) =>
    createEvent(ctx, {
      key: `feature-${key}`,
      title: t(label),
      description: desc(
        `Diese Veranstaltung zeigt: ${label}.`,
        `This event shows: ${label}.`
      ),
      metaDesc: { de: `Event: ${label}`, en: `Event: ${label}` },
      ownerId: editor,
      dates,
      eventTypes: genre(i),
      locationKeys: at(`feature-${key}`),
      ...o,
    });

  await createEvent(ctx, {
    key: "feature-complete",
    title: t("complete"),
    description: desc(
      "Diese Veranstaltung hat jedes Feld ausgefüllt: alle Veranstaltungsarten, alle Begriffe der Barrierefreiheit, vier Termine, drei Orte, Bilder, Eintritt, Veranstalter*in und Social Media.",
      "This event has every field filled in: every event category, every accessibility term, four dates, three venues, images, ticket fee, organiser and social media."
    ),
    metaDesc: {
      de: "Event: complete – jedes Feld ausgefüllt.",
      en: "Event: complete – every field filled in.",
    },
    ownerId: editor,
    dates: [
      dateRow(day(2), "18:00", "21:00"),
      dateRow(day(9), "18:00", "21:00"),
      dateRow(day(16), "18:00", "21:00"),
      dateRow(day(23), "11:00", "14:00"),
    ],
    allTerms: true,
    locationKeys: [AT.kulturhaus, AT.museum, AT.rathaus],
    ticketFee: "12 €, ermäßigt 8 €",
    organiser: p(
      "Kulturamt Lichtenberg",
      "Möllendorffstraße 6",
      "10367 Berlin"
    ),
    address: p("Kulturhaus Karlshorst", "Treskowallee 112", "10318 Berlin"),
    socialMedia: {
      website: "https://complete-event.example.org",
      facebook: "https://facebook.com/complete.event",
      instagram: "https://instagram.com/complete.event",
      twitter: "https://twitter.com/complete_event",
      youtube: "https://youtube.com/@complete.event",
    },
    heroPhoto: 23,
    galleryPhotos: [24, 27, 28],
    // its order number (3) puts it last in this gallery
    sharedGalleryImageIds: [sharedPhoto.id],
  });

  let i = 0;
  await plain(
    "oneDate",
    "1 date",
    [dateRow(day(7), "19:00", "21:00")],
    {},
    i++
  );
  await plain(
    "twelveDates",
    "12 dates",
    Array.from({ length: 12 }, (_, k) =>
      dateRow(day(3 + k * 7), "10:00", "12:00")
    ),
    {},
    i++
  );
  await plain("today", "today", [dateRow(day(0), "19:30", "22:00")], {}, i++);
  await plain(
    "thisWeekend",
    "this weekend",
    [
      dateRow(sat, "15:00", "18:00"),
      dateRow(addDays(sat, 1), "11:00", "13:00"),
    ],
    {},
    i++
  );
  // one date row spanning three days (begin on day 1, end on day 3)
  await plain(
    "multiDay",
    "multi-day",
    [
      {
        date: berlin(day(10)),
        begin: berlin(`${day(10)} 10:00`),
        end: berlin(`${day(12)} 18:00`),
      },
    ],
    {
      description: desc(
        "Ein Termin, der über drei Tage läuft.",
        "One date that runs over three days."
      ),
    },
    i++
  );
  await plain("past", "past", [dateRow(day(-30), "18:00", "20:00")], {}, i++);
  await plain(
    "pastAndUpcoming",
    "past and upcoming",
    [dateRow(day(-14), "18:00", "20:00"), dateRow(day(14), "18:00", "20:00")],
    {},
    i++
  );
  await plain(
    "nextYear",
    "next year",
    [dateRow(day(365), "20:00", "22:00")],
    {},
    i++
  );
  await plain(
    "free",
    "free",
    [dateRow(day(5), "16:00", "18:00")],
    { isFree: true },
    i++
  );
  await plain(
    "ticketFee",
    "ticket fee",
    [dateRow(day(6), "20:00", "22:00")],
    { ticketFee: "15 €" },
    i++
  );
  await plain(
    "priceRange",
    "price range text",
    [dateRow(day(8), "20:00", "23:00")],
    { ticketFee: "5–20 € nach Selbsteinschätzung (pay what you can)" },
    i++
  );
  await plain(
    "endsAtMidnight",
    "ends at midnight",
    [dateRow(day(4), "21:00", "00:00")],
    {},
    i++
  );
  await plain(
    "organiser",
    "organiser",
    [dateRow(day(11), "17:00", "19:00")],
    {
      organiser: p(
        "Kulturverein Weitlingkiez e. V.",
        "Weitlingstraße 70",
        "10317 Berlin"
      ),
    },
    i++
  );
  await plain(
    "deOnly",
    "DE only",
    [dateRow(day(12), "18:00", "20:00")],
    {
      title: { de: "Event: DE only (DE)", en: "" },
      description: { de: p("Nur auf Deutsch."), en: "" },
      metaDesc: { de: "Nur Deutsch", en: "" },
    },
    i++
  );
  await plain(
    "enOnly",
    "EN only",
    [dateRow(day(13), "18:00", "20:00")],
    {
      title: { de: "", en: "Event: EN only (EN)" },
      description: { de: "", en: p("English only.") },
      metaDesc: { de: "", en: "English only" },
    },
    i++
  );
  await plain(
    "html",
    "HTML description",
    [dateRow(day(15), "18:00", "20:00")],
    { description: HTML_SAMPLE },
    i++
  );

  // from here on: no extra link to "Location: many events"
  await plain(
    "noLocation",
    "no location (address only)",
    [dateRow(day(9), "14:00", "16:00")],
    {
      locationKeys: [],
      address: p(
        "Treffpunkt: Bahnhof Lichtenberg, Ausgang Weitlingstraße",
        "10317 Berlin"
      ),
    },
    i++
  );
  await plain(
    "threeLocations",
    "3 locations",
    [dateRow(day(16), "10:00", "17:00")],
    { locationKeys: [AT.kulturhaus, AT.library, AT.schloss] },
    i++
  );
  await plain(
    "longTitle",
    "long title",
    [dateRow(day(17), "18:00", "20:00")],
    {
      title: {
        de: `Event: long title${LONG_TITLE_SUFFIX} (DE)`,
        en: `Event: long title${LONG_TITLE_SUFFIX} (EN)`,
      },
    },
    i++
  );
  await plain(
    "ownedByContributor",
    "owned by contributor",
    [dateRow(day(18), "18:00", "20:00")],
    { ownerId: users.contributor.id, status: PublishStatus.FORREVIEW },
    i++
  );
  await plain(
    "homepageHighlight",
    "homepage highlight",
    [dateRow(day(20), "19:00", "21:00")],
    {
      heroPhoto: 24,
      // held at the town hall, with its own place in Karlshorst, so the homepage shows the difference
      locationKeys: [AT.rathaus],
      ...ownPlace("Zwieseler Straße", "4", "10318", 52.486227, 13.539333),
    },
    i++
  );
  // a past event on the homepage: the cron job cronDbClearItems removes it from the highlights
  await plain(
    "expiredHomepageHighlight",
    "expired homepage highlight",
    [dateRow(day(-2), "19:00", "21:00")],
    { heroPhoto: 26 },
    i++
  );

  const statuses: [string, string, number][] = [
    ["draft", "draft", PublishStatus.DRAFT],
    ["forReview", "for review", PublishStatus.FORREVIEW],
    ["rejected", "rejected", PublishStatus.REJECTED],
    ["trashed", "trashed", PublishStatus.TRASHED],
    ["imported", "imported", PublishStatus.IMPORTED],
    [
      "importedWarnings",
      "imported with warnings",
      PublishStatus.IMPORTEDWARNINGS,
    ],
  ];
  for (const [key, label, status] of statuses)
    await plain(
      key,
      label,
      [dateRow(day(21), "18:00", "20:00")],
      { status, ownerId: key === "forReview" ? users.contributor.id : editor },
      i++
    );
  await plain(
    "suggestion",
    "suggestion",
    [dateRow(day(22), "18:00", "20:00")],
    { status: PublishStatus.SUGGESTION, ownerId: users.ownsSuggestions.id },
    i++
  );

  // shaped like the berlin.de import, but with a feature title
  const sample = ctx.eventData.events[0];
  await plain(
    "importedFromBerlinDe",
    "imported from berlin.de",
    [dateRow(day(19), "14:00", "16:00")],
    {
      ownerId: users.ownsImports.id,
      isImported: true,
      importedEventHash: hash({ id: `feature-${sample.event_id}` }),
      meta: { event: sample, lastUpdate: new Date().toUTCString() },
      socialMedia: { website: sample.event_homepage },
    },
    i++
  );

  await plain(
    "ownPlaceHost1",
    "own place, host 1",
    [dateRow(day(24), "18:00", "20:00")],
    {
      locationKeys: [AT.ownPlaceHost],
      ...ownPlace("Weitlingstraße", "30", "10317", 52.5105, 13.495),
      directions:
        "<p>Vom S-Bahnhof Lichtenberg zu Fuß durch die Weitlingstraße, <strong>der Eingang liegt im Hof links</strong>.</p>",
      placeTerms: [
        {
          taxonomy: "typeOfInstitution",
          keys: ["begegnung", "kulturinitiativen"],
        },
        { taxonomy: "typeOfOrganisation", keys: ["frei"] },
        { taxonomy: "targetAudience", keys: ["familien"] },
      ],
      accessibility: ["rollstuhlgerecht", "wc-rollstuhlgerecht"],
    },
    i++
  );
  await plain(
    "ownPlaceHost2",
    "own place, host 2",
    [dateRow(day(25), "18:00", "20:00")],
    {
      locationKeys: [AT.ownPlaceHost],
      ...ownPlace("Gudrunstraße", "20", "10365", 52.514, 13.499),
      directions:
        "<p>Mit der Buslinie 240 bis <em>Gudrunstraße</em>, dann etwa 200 Meter zu Fuß.</p>",
      placeTerms: [
        { taxonomy: "typeOfInstitution", keys: ["kultureinrichtungen"] },
        { taxonomy: "targetAudience", keys: ["kinder", "senioren"] },
      ],
      // no accessibility terms of its own: the website shows the ones of its host location
      accessibility: [],
    },
    i++
  );
  await plain(
    "ownPlaceHost3",
    "own place, host 3",
    [
      dateRow(day(26), "17:00", "19:00"),
      dateRow(day(27), "17:00", "19:00"),
      dateRow(day(28), "17:00", "19:00"),
    ],
    {
      locationKeys: [AT.ownPlaceHost],
      ...ownPlace("Herzbergstraße", "40", "10365", 52.515, 13.49),
      directions:
        "<p>Die Straßenbahn bis Haltestelle Herzbergstraße/Siegfriedstraße nehmen.<br>Dann den Schildern folgen.</p>",
      placeTerms: [
        { taxonomy: "typeOfInstitution", keys: ["bildung"] },
        { taxonomy: "typeOfOrganisation", keys: ["oeffentlich"] },
        { taxonomy: "targetAudience", keys: ["migrantinnen"] },
      ],
      accessibility: ["rollstuhl-geeignet", "parkplatz"],
    },
    i++
  );
  await plain(
    "ownPlaceNoVenue",
    "own place, no venue",
    [dateRow(day(29), "15:00", "17:00")],
    {
      locationKeys: [],
      ...ownPlace("Siegfriedstraße", "100", "10365", 52.5165, 13.4965),
      directions:
        '<p>Treffpunkt am Spielplatz hinter dem Einkaufszentrum, <a href="https://www.openstreetmap.org/?mlat=52.5165&amp;mlon=13.4965">Lage auf der Karte</a>.</p>',
      placeTerms: [
        { taxonomy: "typeOfInstitution", keys: ["kunst-stadtraum"] },
        { taxonomy: "typeOfOrganisation", keys: ["frei"] },
        { taxonomy: "targetAudience", keys: ["familien", "kinder"] },
      ],
      accessibility: ["fahrrad", "wc-geeignet"],
    },
    i++
  );
  // the venue keeps its own point; the event has another one
  await plain(
    "ownPlaceAndVenue",
    "own place and venue",
    [dateRow(day(30), "19:00", "21:00")],
    {
      locationKeys: [AT.kulturhaus],
      ...ownPlace("Gundelfinger Straße", "20", "10318", 52.4835, 13.5262),
      directions:
        "<p><strong>Außenbühne:</strong> der Eingang liegt an der Gundelfinger Straße.</p><p>Bei Regen findet das Konzert im <em>Kulturhaus</em> statt.</p>",
      placeTerms: [
        { taxonomy: "typeOfInstitution", keys: ["kuenstler"] },
        { taxonomy: "typeOfOrganisation", keys: ["privat"] },
        { taxonomy: "targetAudience", keys: ["beeintraechtigung"] },
      ],
      // no accessibility terms of its own: the website shows the ones of its venue
      accessibility: [],
    },
    i++
  );
  // no accessibility terms of its own: the website shows the ones of its single venue
  await plain(
    "accessibilityFromVenue",
    "accessibility from venue",
    [dateRow(day(31), "18:00", "20:00")],
    { locationKeys: [AT.complete], accessibility: [] },
    i++
  );
  await plain(
    "tomorrow",
    "tomorrow",
    [dateRow(day(1), "19:30", "22:00")],
    {},
    i++
  );
  // last, so the ids of the feature events above do not change
  await plain(
    "manyImages",
    "many images",
    [dateRow(day(32), "18:00", "20:00")],
    { galleryPhotos: [1, 2, 4, 5, 6, 7, 10, 12, 13, 16] },
    i++
  );
  await plain(
    "imageFailed",
    "image processing failed",
    [dateRow(day(33), "18:00", "20:00")],
    { galleryPhotos: [5], galleryStatus: ImageStatus.ERROR },
    i++
  );
}
