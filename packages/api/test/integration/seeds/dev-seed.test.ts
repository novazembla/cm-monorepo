/**
 * Dev seed `src/db/seed/dev/index.ts` (run by hand: `npm run package:api:db:seed:dev:init`),
 * run in-process against the test DB: it empties the database itself and writes the full data set.
 * Checks what manual testing in the admin relies on (packages/api/src/db/seed/dev/DESIGN.md, "Verification").
 *
 * The integration setup empties the database before every test, so one test runs the seed and
 * makes all checks (expect.soft: every failing check is reported).
 */
import { describe, expect, it, vi } from "vitest";
import {
  ImageStatus,
  eventsQueryGQL,
  PublishStatus,
  locationsQueryGQL,
} from "@culturemap/core";
import { testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { runScript } from "../../support/scripts";
import { expectFound } from "../../support/graphql-result";

type Counts = Record<string, number>;
type LabelledItem = { id?: unknown; label?: unknown };
type TitledRows = { title: { de: string; en: string } }[];
type HomepageHighlight = {
  title?: { de?: string; en?: string };
  description?: { de?: string };
  hasOwnPlace?: boolean;
  lat?: number | null;
  lng?: number | null;
  location?: { lat?: number | null; lng?: number | null } | null;
};
type MapFeatures = { features?: MapFeature[] };
type MapFeature = {
  properties?: { type?: string; color?: string; title?: { en?: string } };
};

const runSeed = (argv: string[]) =>
  runScript("dev-seed", argv) as Promise<Counts>;

const loadData = async () => {
  vi.resetModules();
  const loc = await import("../../../src/db/seed/dev/data/locations");
  const lib = await import("../../../src/db/seed/dev/lib");
  return { FEATURES: loc.FEATURES, inArea: lib.inArea };
};

describe("dev seed", () => {
  it("refuses to run without --reset and leaves the database as it was", async () => {
    const before = await testDb().user.count();
    await expect(runSeed([])).rejects.toThrow(/--reset/);
    expect(await testDb().user.count()).toBe(before);
  });

  it("writes the planned data set (volume, feature records, map area and groups, dates, images, settings, API list and search) and a second run gives the same data", async () => {
    const counts = await runSeed(["--reset"]);
    const db = testDb();
    const { FEATURES, inArea } = await loadData();

    // volume: locations and events fill 4 admin pages of 30 (last one partial), users 2 pages (< 40)
    expect
      .soft({
        locationPages: Math.ceil(counts.locations / 30),
        locationsLastPagePartial: counts.locations % 30 !== 0,
        eventPages: Math.ceil(counts.events / 30),
        userPages: Math.ceil(counts.users / 30),
        usersBelow40: counts.users < 40,
        tours: counts.tours,
        pages: counts.pages,
        taxonomies: counts.taxonomies,
      })
      .toEqual({
        locationPages: 4,
        locationsLastPagePartial: true,
        eventPages: 4,
        userPages: 2,
        usersBelow40: true,
        tours: 15,
        pages: 39,
        taxonomies: 5,
      });

    // the public website links to these pages from its navigation, footer and home page: each is published under both slugs
    const linkedSlugs = [
      ["inhalte-vorschlagen", "suggest-content"],
      ["ueber-die-kulturkarte", "about-the-culture-map"],
      ["barrierefreiheit", "accessibility-information"],
      ["orte-einbinden", "embed-locations"],
      ["nutzungshinweise", "usage-guidance"],
      ["datenschutzinformation", "privacy-information"],
      ["impressum", "imprint"],
      ["kultur-in-lichtenberg", "culture-map-project"],
    ];
    const linkedPages = await db.page.findMany({
      where: { slug_de: { in: linkedSlugs.map(([de]) => de) } },
      select: {
        slug_de: true,
        slug_en: true,
        status: true,
        title_de: true,
        title_en: true,
      },
    });
    expect
      .soft(
        linkedSlugs.map(([de]) => {
          const page = linkedPages.find((p) => p.slug_de === de);
          return (
            page && {
              slug: [page.slug_de, page.slug_en],
              published: page.status === PublishStatus.PUBLISHED,
              titled: page.title_de !== "" && page.title_en !== "",
            }
          );
        })
      )
      .toEqual(
        linkedSlugs.map((slug) => ({ slug, published: true, titled: true }))
      );

    // every feature location exists with its self-describing title
    const titles = new Set(
      (
        await db.location.findMany({
          select: { title_de: true, title_en: true },
        })
      ).flatMap((r) => [r.title_de, r.title_en])
    );
    const missing = FEATURES.filter(
      (f) =>
        f.key !== "longTitle" &&
        !titles.has(`AAA Location: ${f.title} (DE)`) &&
        !titles.has(`AAA Location: ${f.title} (EN)`)
    );
    expect
      .soft(
        missing.map((f) => f.title),
        "missing feature locations"
      )
      .toEqual([]);

    // map: inside the area ellipse; every Einrichtungsart term is the primary term of >= 3 locations and has colours
    const outside = (
      await db.location.findMany({
        where: { lat: { not: null } },
        select: { title_de: true, lat: true, lng: true },
      })
    ).filter(
      (l) =>
        !inArea({
          lat: expectFound(l.lat, "l.lat"),
          lng: expectFound(l.lng, "l.lng"),
        })
    );
    const tax = await db.taxonomy.findFirstOrThrow({
      where: { slug_de: "einrichtungsart" },
      include: {
        terms: {
          include: { _count: { select: { primaryTermsLocations: true } } },
        },
      },
    });
    // the term of the events with their own place (named by the setting) is no location group
    const eventPlaceSetting = await db.setting.findUniqueOrThrow({
      where: { key: "eventPlaceTermId" },
    });
    const eventPlaceTermId = Number(
      (eventPlaceSetting.value as { json?: unknown } | null)?.json
    );
    expect
      .soft({
        outside: outside.map((l) => l.title_de),
        thinGroups: tax.terms
          .filter(
            (t) =>
              t.id !== eventPlaceTermId && t._count.primaryTermsLocations < 3
          )
          .map((t) => t.name_de),
        colours: tax.terms.every((t) => t.color && t.colorDark),
      })
      .toEqual({ outside: [], thinGroups: [], colours: true });

    // the term "Veranstaltungsort" is in Einrichtungsart, last, coloured, carried by no location; the setting names it
    const placeTerm = tax.terms.find((t) => t.id === eventPlaceTermId);
    expect
      .soft({
        name: [placeTerm?.name_de, placeTerm?.name_en],
        slug: [placeTerm?.slug_de, placeTerm?.slug_en],
        colour: [placeTerm?.color, placeTerm?.colorDark],
        last: Math.max(...tax.terms.map((t) => t.id)) === eventPlaceTermId,
        locations: await db.location.count({
          where: { terms: { some: { id: eventPlaceTermId } } },
        }),
      })
      .toEqual({
        name: ["Veranstaltungsort", "Event location"],
        slug: ["veranstaltungsort", "event-location"],
        colour: ["#7A4FD6", "#4F2F9A"],
        last: true,
        locations: 0,
      });

    // Location: complete carries every term of every location taxonomy, a primary term, hero + 4 gallery images
    const complete = await db.location.findFirstOrThrow({
      where: { title_de: "AAA Location: complete (DE)" },
      include: { terms: true, primaryTerms: true, images: true },
    });
    const locationTerms = await db.term.count({
      where: {
        id: { not: eventPlaceTermId },
        taxonomy: { modules: { some: { key: "location" } } },
      },
    });
    expect
      .soft({
        terms: complete.terms.length,
        primary: complete.primaryTerms.length,
        gallery: complete.images.length,
        hero: !!complete.heroImageId,
      })
      .toEqual({ terms: locationTerms, primary: 1, gallery: 4, hero: true });

    // Location: many images holds the most a gallery may hold
    const manyImages = await db.location.findFirstOrThrow({
      where: { title_de: { contains: "Location: many images" } },
      include: { images: true },
    });
    expect.soft(manyImages.images).toHaveLength(10);

    // Event: many images holds ten; Event: image processing failed has one gallery image in ERROR
    const eventManyImages = await db.event.findFirstOrThrow({
      where: { title_de: { contains: "Event: many images" } },
      include: { images: true },
    });
    const eventImageFailed = await db.event.findFirstOrThrow({
      where: { title_de: { contains: "Event: image processing failed" } },
      include: { images: true },
    });
    expect
      .soft({
        many: eventManyImages.images.length,
        failed: eventImageFailed.images.map((i) => i.status),
      })
      .toEqual({ many: 10, failed: [ImageStatus.ERROR] });

    // one gallery photo of Event: complete is also in the gallery of Location: complete, and sorts last
    const eventComplete = await db.event.findFirstOrThrow({
      where: { title_de: "Event: complete (DE)" },
      include: { images: { orderBy: [{ orderNumber: "asc" }, { id: "asc" }] } },
    });
    const sharedWithLocation = await db.image.findMany({
      where: {
        events: { some: { id: eventComplete.id } },
        locations: { some: { id: complete.id } },
      },
    });
    expect
      .soft({
        gallery: eventComplete.images.length,
        shared: sharedWithLocation.map((i) => i.id),
        sharedLast: eventComplete.images.at(-1)?.id,
      })
      .toEqual({
        gallery: 4,
        shared: [sharedWithLocation[0]?.id],
        sharedLast: sharedWithLocation[0]?.id,
      });
    expect.soft(sharedWithLocation).toHaveLength(1);

    // firstEventDate / lastEventDate follow the dates of every event
    const events = await db.event.findMany({ include: { dates: true } });
    const wrongDates = events.filter((e) => {
      if (!e.dates.length) return e.firstEventDate !== null;
      const t = e.dates.map((d) => d.date.getTime());
      return (
        e.firstEventDate?.getTime() !== Math.min(...t) ||
        e.lastEventDate?.getTime() !== Math.max(...t)
      );
    });
    expect
      .soft(
        wrongDates.map((e) => e.title_de),
        "events with wrong first/last date"
      )
      .toEqual([]);

    // imported events link to their berlin.de venue and carry event types
    const imported = await db.event.findMany({
      where: { isImported: true, importedEventHash: { not: null } },
      include: { locations: true, terms: true },
    });
    expect
      .soft({
        many: imported.length > 60,
        linked:
          imported.filter((e) => e.locations.length === 1).length /
            imported.length >
          0.95,
        withTerms: imported.every((e) => e.terms.length > 0),
      })
      .toEqual({ many: true, linked: true, withTerms: true });

    // events with their own place: a point inside the area, a full address, a host location, and on the map
    const ownPlaceTitles = [
      "Event: own place, host 1",
      "Event: own place, host 2",
      "Event: own place, host 3",
      "Event: own place, no venue",
      "Event: own place and venue",
    ];
    const ownPlaceEvents = await db.event.findMany({
      where: { title_en: { in: ownPlaceTitles.map((x) => `${x} (EN)`) } },
      include: { locations: true, dates: true },
      orderBy: { title_en: "asc" },
    });
    const host = await db.location.findFirst({
      where: { title_en: "AAA Location: hosts own-place events (EN)" },
      include: { events: true },
    });
    const venueEvent = ownPlaceEvents.find(
      (e) => e.title_en === "Event: own place and venue (EN)"
    );
    expect
      .soft({
        titles: ownPlaceEvents.map((e) => e.title_en).sort(),
        ownPlace: ownPlaceEvents.every((e) => e.hasOwnPlace),
        points: ownPlaceEvents.every(
          (e) =>
            e.lat !== null &&
            e.lng !== null &&
            inArea({ lat: e.lat, lng: e.lng })
        ),
        addresses: ownPlaceEvents.every((e) => {
          const a = e.fullAddress as Record<string, string>;
          return !!(a.street1 && a.houseNumber && a.postCode && a.city);
        }),
        hostPublished: host?.status === PublishStatus.PUBLISHED,
        hostEvents: host?.events
          .filter((e) => e.title_en.startsWith("Event: own place, host"))
          .map((e) => e.title_en)
          .sort(),
        noVenue: ownPlaceEvents.find(
          (e) => e.title_en === "Event: own place, no venue (EN)"
        )?.locations.length,
        venueLinked: venueEvent?.locations.length === 1,
        venueHasOtherEvents:
          (await db.event.count({
            where: {
              locations: { some: { id: venueEvent?.locations[0]?.id } },
            },
          })) > 1,
        upcoming: ownPlaceEvents.every(
          (e) =>
            e.dates.length > 0 &&
            expectFound(e.lastEventDate, "e.lastEventDate") >= new Date()
        ),
      })
      .toEqual({
        titles: ownPlaceTitles.map((x) => `${x} (EN)`).sort(),
        ownPlace: true,
        points: true,
        addresses: true,
        hostPublished: true,
        hostEvents: [1, 2, 3].map((n) => `Event: own place, host ${n} (EN)`),
        noVenue: 0,
        venueLinked: true,
        venueHasOtherEvents: true,
        upcoming: true,
      });

    // own-place events: directions as HTML with every allowed format, place terms of the mapped taxonomies (never the event place term itself), own accessibility terms except at the two that take their venue's
    const ownDetails = await db.event.findMany({
      where: { title_en: { in: ownPlaceTitles.map((x) => `${x} (EN)`) } },
      include: {
        placeTerms: true,
        terms: true,
        locations: { include: { terms: true } },
      },
    });
    const a11yId = (
      await db.taxonomy.findFirst({
        where: { slug_en: "accessibility-information" },
      })
    )?.id;
    const directionsHtml = ownDetails.map((e) => e.directions ?? "").join("\n");
    const withoutOwnA11y = ownDetails
      .filter((e) => !e.terms.some((t) => t.taxonomyId === a11yId))
      .sort((a, b) => a.title_en.localeCompare(b.title_en));
    expect
      .soft({
        allHtml: ownDetails.every((e) =>
          /^<p>.*<\/p>$/s.test(e.directions ?? "")
        ),
        formats: ["<strong>", "<em>", "<br>", '<a href="https://'].map((tag) =>
          directionsHtml.includes(tag)
        ),
        severalTaxonomies: ownDetails.map(
          (e) => new Set(e.placeTerms.map((t) => t.taxonomyId)).size >= 2
        ),
        mappedTaxonomiesUsed: new Set(
          ownDetails.flatMap((e) => e.placeTerms.map((t) => t.taxonomyId))
        ).size,
        noEventPlaceTerm: ownDetails.every(
          (e) => !e.placeTerms.some((t) => t.id === eventPlaceTermId)
        ),
        withoutOwnA11y: withoutOwnA11y.map((e) => e.title_en),
        venueA11yTerms: withoutOwnA11y.map(
          (e) =>
            e.locations.length === 1 &&
            e.locations[0].terms.some((t) => t.taxonomyId === a11yId)
        ),
      })
      .toEqual({
        allHtml: true,
        formats: [true, true, true, true],
        severalTaxonomies: ownDetails.map(() => true),
        mappedTaxonomiesUsed: 3,
        noEventPlaceTerm: true,
        withoutOwnA11y: [
          "Event: own place and venue (EN)",
          "Event: own place, host 2 (EN)",
        ],
        venueA11yTerms: [true, true],
      });

    // an event without accessibility terms of its own, at one venue that has several (the website shows the venue's)
    const fromVenue = await db.event.findFirst({
      where: { title_en: "Event: accessibility from venue (EN)" },
      include: {
        terms: true,
        locations: { include: { terms: true } },
      },
    });
    const a11yTaxonomy = await db.taxonomy.findFirst({
      where: { slug_en: "accessibility-information" },
    });
    expect
      .soft({
        published: fromVenue?.status === PublishStatus.PUBLISHED,
        ownA11yTerms: fromVenue?.terms.filter(
          (t) => t.taxonomyId === a11yTaxonomy?.id
        ).length,
        venues: fromVenue?.locations.length,
        venueA11yTerms:
          (fromVenue?.locations[0]?.terms.filter(
            (t) => t.taxonomyId === a11yTaxonomy?.id
          ).length ?? 0) >= 2,
      })
      .toEqual({
        published: true,
        ownA11yTerms: 0,
        venues: 1,
        venueA11yTerms: true,
      });

    // images: converted by the app's converter; the failed ones (the hero image of Location: image processing
    // failed, the gallery image of Event: image processing failed) stay in ERROR
    const ready = await db.image.findFirstOrThrow({
      where: { status: ImageStatus.READY },
    });
    const sizes = Object.keys(
      (ready.meta as { availableSizes?: object }).availableSizes ?? {}
    );
    expect
      .soft({
        uploaded: await db.image.count({
          where: { status: ImageStatus.UPLOADED },
        }),
        hasOriginal: sizes.includes("original"),
        hasResized: sizes.length > 1,
        failed: await db.image.count({ where: { status: ImageStatus.ERROR } }),
      })
      .toEqual({ uploaded: 0, hasOriginal: true, hasResized: true, failed: 2 });

    // settings and homepage settings
    const taxMapping = (
      await db.setting.findUniqueOrThrow({ where: { key: "taxMapping" } })
    ).value as { json: Record<string, unknown> };
    const highlights = (
      await db.setting.findUniqueOrThrow({ where: { key: "highlights" } })
    ).value as { json: { id?: number; item?: LabelledItem }[] };
    expect
      .soft({
        taxMapping: Object.keys(taxMapping.json).sort(),
        highlights: highlights.json.length,
        keys: (
          await db.setting.findMany({
            select: { key: true },
            orderBy: { key: "asc" },
          })
        ).map((s) => s.key),
      })
      .toEqual({
        taxMapping: [
          "accessibility",
          "eventType",
          "targetAudience",
          "typeOfInstitution",
          "typeOfOrganisation",
        ],
        highlights: 7,
        keys: [
          "centerOfGravity",
          "contactEmail",
          "contactInfo",
          "defaultMetaDesc",
          "eventPlaceTermId",
          "highlights",
          "metaDesc",
          "missionStatement",
          "missionStatementPage",
          "quickSearchInfo",
          "suggestionsIntro",
          "suggestionsIntroEvent",
          "suggestionsMetaDesc",
          "suggestionsTandCInfo",
          "taxMapping",
        ],
      });

    // setting value shapes as the admin's Settings form saves and loads them (strings, { de, en }, { lat, lng })
    const json = async (key: string) =>
      (
        (await db.setting.findUniqueOrThrow({ where: { key } })).value as {
          json: Record<string, unknown>;
        }
      ).json;
    const multilang = [
      "suggestionsIntro",
      "suggestionsIntroEvent",
      "suggestionsTandCInfo",
      "suggestionsMetaDesc",
      "quickSearchInfo",
      "defaultMetaDesc",
    ];
    const shapes: Record<string, string> = {};
    for (const key of ["contactEmail", "contactInfo"])
      shapes[key] = typeof (await json(key));
    for (const key of multilang)
      shapes[key] = Object.keys(await json(key))
        .sort()
        .join(",");
    shapes.centerOfGravity = Object.keys(await json("centerOfGravity"))
      .sort()
      .join(",");
    expect.soft(shapes).toEqual({
      contactEmail: "string",
      contactInfo: "string",
      ...Object.fromEntries(multilang.map((k) => [k, "de,en"])),
      centerOfGravity: "lat,lng",
    });

    // homepage items in the shape the admin's autocomplete saves and shows: { id, label } with a string label
    const isLabelled = (item: LabelledItem | undefined, id?: number) =>
      typeof item?.id === "number" &&
      (id === undefined || item.id === id) &&
      typeof item?.label === "string" &&
      item.label !== "";
    const missionPage = await json("missionStatementPage");
    expect
      .soft({
        highlightItems: highlights.json.map((h) => isLabelled(h.item, h.id)),
        missionStatementPage: isLabelled(missionPage),
      })
      .toEqual({
        highlightItems: [true, true, true, true, true, true, true],
        missionStatementPage: true,
      });

    // imports/exports: the processed ones have files
    expect
      .soft({
        importProcessed: await db.dataImport.count({
          where: { title: "Import: events, processed", status: 4 },
        }),
        exportsWithFile: await db.dataExport.count({
          where: { fileId: { not: null } },
        }),
      })
      .toEqual({ importProcessed: 1, exportsWithFile: 2 });

    // through the API: the editor logs in with the seed password, page 4 of the location list is partial, the search finds a seeded location
    const api = await startTestApi();
    const editor = await api.login("editor@user.com", "editor");
    const page4 = await api.gql<{
      locations?: {
        totalCount?: number;
        locations?: { title?: { de?: string } }[];
      };
    }>(
      locationsQueryGQL,
      { where: {}, orderBy: { id: "asc" }, pageIndex: 3, pageSize: 30 },
      { as: editor }
    );
    const search = await api.gql<{
      locations?: {
        totalCount?: number;
        locations?: { title?: { de?: string } }[];
      };
    }>(
      locationsQueryGQL,
      {
        where: { fullText: { contains: "Weitling" } },
        pageIndex: 0,
        pageSize: 30,
      },
      { as: editor }
    );
    // the website's list (anonymous, published, sorted by title in the visitor's language, then id) shows every feature location before all others
    const featureTitles = new Set(
      FEATURES.flatMap((f) => [
        `Location: ${f.title} (DE)`,
        `Location: ${f.title} (EN)`,
      ])
    );
    const isFeature = (t?: string) =>
      !!t &&
      (featureTitles.has(t.replace(/^AAA /, "")) ||
        t.startsWith("AAA Location: long title"));
    for (const lang of ["de", "en"] as const) {
      const list = await api.gql<{ locations?: { locations?: TitledRows } }>(
        locationsQueryGQL,
        {
          where: { status: PublishStatus.PUBLISHED },
          orderBy: [{ [`title_${lang}`]: "asc" }, { id: "asc" }],
          pageIndex: 0,
          pageSize: 500,
        }
      );
      const rows: TitledRows = list.data?.locations?.locations ?? [];
      const flags = rows.map(
        (r) => isFeature(r.title.de) || isFeature(r.title.en)
      );
      expect
        .soft(
          {
            hasFeatures: flags.includes(true),
            hasOthers: flags.includes(false),
            featuresFirst: flags.lastIndexOf(true) < flags.indexOf(false),
          },
          `feature locations first in the list sorted by title_${lang}`
        )
        .toEqual({ hasFeatures: true, hasOthers: true, featuresFirst: true });
    }
    // the website's event list (anonymous; a date before today + 100 days; by first date, title, id) shows every feature event before all others, and every other event is still listed
    const isFeatureEvent = (t?: string) => !!t && t.startsWith("Event: ");
    const lookAheadEnd = new Date(
      new Date().setUTCHours(0, 0, 0, 0) + 100 * 86400000
    ).toISOString();
    const otherEvents = await db.event.count({
      where: {
        status: PublishStatus.PUBLISHED,
        NOT: [
          { title_de: { startsWith: "Event: " } },
          { title_en: { startsWith: "Event: " } },
        ],
      },
    });
    for (const lang of ["de", "en"] as const) {
      const list = await api.gql<{ events?: { events?: TitledRows } }>(
        eventsQueryGQL,
        {
          where: { dates: { some: { date: { lt: lookAheadEnd } } } },
          orderBy: [
            { firstEventDate: "asc" },
            { [`title_${lang}`]: "asc" },
            { id: "asc" },
          ],
          pageIndex: 0,
          pageSize: 500,
        }
      );
      const rows: TitledRows = list.data?.events?.events ?? [];
      const flags = rows.map(
        (r) => isFeatureEvent(r.title.de) || isFeatureEvent(r.title.en)
      );
      expect
        .soft(
          {
            hasFeatures: flags.includes(true),
            featuresFirst: flags.lastIndexOf(true) < flags.indexOf(false),
            otherListed: flags.filter((f) => !f).length,
          },
          `feature events first in the list sorted by title_${lang}`
        )
        .toEqual({
          hasFeatures: true,
          featuresFirst: true,
          otherListed: otherEvents,
        });
    }
    // the website's date filters (local midnight, as in the frontend's event list): each shows at least one event, and only feature events (the others start later)
    const startOfToday = new Date().setHours(0, 0, 0, 0);
    const dayMs = 86400000;
    const weekday = new Date(startOfToday).getDay();
    const from = (n: number) => new Date(startOfToday + n * dayMs);
    const weekendRange: [Date, Date] =
      weekday === 6
        ? [from(0), from(2)]
        : weekday === 0
          ? [from(0), from(1)]
          : [from(6 - weekday), from(8 - weekday)];
    const ranges: Record<string, [Date, Date]> = {
      today: [from(0), from(1)],
      tomorrow: [from(1), from(2)],
      "7days": [from(0), from(7)],
      weekend: weekendRange,
    };
    const filtered: Record<string, { count: number; others: string[] }> = {};
    for (const [name, [begin, end]] of Object.entries(ranges)) {
      const res = await api.gql<{ events?: { events?: TitledRows } }>(
        eventsQueryGQL,
        {
          where: {
            AND: [
              { dates: { some: { date: { lt: lookAheadEnd } } } },
              {
                dates: {
                  some: {
                    AND: [
                      { date: { gte: begin.toISOString() } },
                      { date: { lt: end.toISOString() } },
                    ],
                  },
                },
              },
            ],
          },
          orderBy: [{ firstEventDate: "asc" }, { id: "asc" }],
          pageIndex: 0,
          pageSize: 500,
        }
      );
      const rows: TitledRows = res.data?.events?.events ?? [];
      filtered[name] = {
        count: rows.length,
        others: rows
          .filter(
            (r) => !isFeatureEvent(r.title.de) && !isFeatureEvent(r.title.en)
          )
          .map((r) => r.title.de),
      };
    }
    expect
      .soft(
        Object.fromEntries(
          Object.entries(filtered).map(([k, v]) => [
            k,
            { listed: v.count > 0, others: v.others },
          ])
        ),
        "date filters of the website's event list"
      )
      .toEqual(
        Object.fromEntries(
          Object.keys(ranges).map((k) => [k, { listed: true, others: [] }])
        )
      );
    const frontendSettings = await api.gql<{
      frontendSettings?: { eventPlaceTermId?: unknown };
    }>("query { frontendSettings { eventPlaceTermId } }", {});
    // the second highlight has two paragraphs; its card text keeps one space between them
    const homepage = await api.gql<{
      homepage?: { highlights?: HomepageHighlight[] };
    }>("query { homepage { highlights } }", {});
    const twoParagraphs = homepage.data?.homepage?.highlights?.[1];
    expect
      .soft({
        title: twoParagraphs?.title?.de,
        description: twoParagraphs?.description?.de,
      })
      .toEqual({
        title: "AAA Location: two paragraph description (DE)",
        description:
          "Seit vielen Jahren gehört Schloss Friedrichsfelde zu den festen Adressen der Lichtenberger Kulturlandschaft. Das ist ein zweiter Paragraph der als Highlight nur mit einem Leerzeichen getrennt angezeigt werden sollte.",
      });
    // the homepage highlight event is shown at its own place, away from its venue; the second highlight location has a point
    const highlightEvent = homepage.data?.homepage?.highlights?.[3];
    expect
      .soft({
        title: highlightEvent?.title?.en,
        hasOwnPlace: highlightEvent?.hasOwnPlace,
        ownPoint:
          typeof highlightEvent?.lat === "number" &&
          typeof highlightEvent?.lng === "number" &&
          inArea({ lat: highlightEvent.lat, lng: highlightEvent.lng }),
        venue:
          typeof highlightEvent?.location?.lat === "number" &&
          (highlightEvent.location.lat !== highlightEvent.lat ||
            highlightEvent.location.lng !== highlightEvent.lng),
        locationPoint:
          typeof twoParagraphs?.lat === "number" &&
          typeof twoParagraphs?.lng === "number" &&
          inArea({ lat: twoParagraphs.lat, lng: twoParagraphs.lng }),
      })
      .toEqual({
        title: "Event: homepage highlight (EN)",
        hasOwnPlace: true,
        ownPoint: true,
        venue: true,
        locationPoint: true,
      });
    // the third highlight is an event without any point: no own place, no venue
    const noPointEvent = homepage.data?.homepage?.highlights?.[2];
    expect
      .soft({
        title: noPointEvent?.title?.en,
        hasOwnPlace: noPointEvent?.hasOwnPlace,
        lat: noPointEvent?.lat,
        lng: noPointEvent?.lng,
        location: noPointEvent?.location,
      })
      .toEqual({
        title: "Event: no location (address only) (EN)",
        hasOwnPlace: false,
        lat: null,
        lng: null,
        location: null,
      });
    // the highlighted tour does not start on the point of a feature location (the homepage would show two items on one spot)
    const tourStops = await db.tourStop.findMany({
      where: { tour: { title_en: "Tour: complete (EN)" } },
      orderBy: { number: "asc" },
      select: { location: { select: { lat: true, lng: true } } },
    });
    const featurePoints = (
      await db.location.findMany({
        where: { title_en: { startsWith: "AAA Location:" } },
        select: { lat: true, lng: true },
      })
    ).map((l) => `${l.lat},${l.lng}`);
    const firstStop = tourStops[0]?.location;
    expect
      .soft({
        stops: tourStops.length,
        firstStopHasPoint:
          typeof firstStop?.lat === "number" &&
          typeof firstStop?.lng === "number",
        firstStopAtFeaturePoint: featurePoints.includes(
          `${firstStop?.lat},${firstStop?.lng}`
        ),
      })
      .toEqual({
        stops: 4,
        firstStopHasPoint: true,
        firstStopAtFeaturePoint: false,
      });
    const highlightRow = await db.event.findFirst({
      where: { title_en: "Event: homepage highlight (EN)" },
    });
    expect
      .soft([highlightEvent?.lat, highlightEvent?.lng])
      .toEqual([highlightRow?.lat, highlightRow?.lng]);
    const geojson = await api.rest.get("/geojson");
    const mapEventTitles = (geojson.json<MapFeatures>().features ?? [])
      .filter((f: MapFeature) => f.properties?.type === "event")
      .map((f: MapFeature) => f.properties?.title?.en);
    expect
      .soft(
        ownPlaceTitles.filter((x) => !mapEventTitles.includes(`${x} (EN)`)),
        "own-place events missing on the map"
      )
      .toEqual([]);
    // the frontend learns the term; its colour is the event pins' colour; filtering by it shows the own-place events only
    const placeOnly = await api.rest.get(`/geojson?terms=${eventPlaceTermId}`);
    const placeFeatures = placeOnly.json<MapFeatures>().features ?? [];
    expect
      .soft({
        errors: frontendSettings.errors,
        eventPlaceTermId: String(
          frontendSettings.data?.frontendSettings?.eventPlaceTermId
        ),
        eventColours: [
          ...new Set(
            (geojson.json<MapFeatures>().features ?? [])
              .filter((f: MapFeature) => f.properties?.type === "event")
              .map((f: MapFeature) => f.properties?.color)
          ),
        ],
        filtered: placeFeatures
          .map((f: MapFeature) => [f.properties?.type, f.properties?.title?.en])
          .sort(),
      })
      .toEqual({
        errors: undefined,
        eventPlaceTermId: String(eventPlaceTermId),
        eventColours: ["#7A4FD6"],
        filtered: [...ownPlaceTitles, "Event: homepage highlight"]
          .map((x) => ["event", `${x} (EN)`])
          .sort(),
      });
    const total = page4.data?.locations?.totalCount ?? 0;
    expect
      .soft({
        errors: [page4.errors, search.errors],
        page4: page4.data?.locations?.locations?.length,
        found: (search.data?.locations?.locations ?? []).some((l) =>
          /Weitling/.test(l.title?.de ?? "")
        ),
      })
      .toEqual({
        errors: [undefined, undefined],
        page4: total - 90,
        found: true,
      });

    // records last changed through an edit link: one location, one event, links in every state, one with the fixed dev token
    const { DEV_SHARE_TOKEN } = await import(
      "../../../src/db/seed/dev/shareLinks"
    );
    const { shareSecretHash } = await import(
      "../../../src/services/serviceShareLink"
    );
    const linked = {
      location: await db.location.findFirstOrThrow({
        where: { title_en: "AAA Location: changed through an edit link (EN)" },
        include: { shareLinks: true },
      }),
      event: await db.event.findFirstOrThrow({
        where: { title_en: "Event: changed through an edit link (EN)" },
        include: { shareLinks: true },
      }),
    };
    const nowMs = Date.now();
    const state = (l: { revokedAt: Date | null; expiresAt: Date }) =>
      l.revokedAt
        ? "revoked"
        : l.expiresAt.getTime() < nowMs
          ? "expired"
          : "active";
    for (const [kind, record] of Object.entries(linked)) {
      expect
        .soft(
          {
            kind,
            status: record.status,
            states: record.shareLinks.map(state).sort(),
            savedAfterChange: record.shareLinks.some(
              (l) => l.lastSavedAt && l.lastSavedAt >= record.updatedAt
            ),
            noted: record.shareLinks.some((l) => l.note !== ""),
          },
          `${kind} with edit links`
        )
        .toEqual({
          kind,
          status: PublishStatus.FORREVIEW,
          states:
            kind === "location"
              ? ["active", "active", "active", "expired", "revoked"]
              : ["active", "active", "expired", "revoked"],
          savedAfterChange: true,
          noted: true,
        });
    }
    expect
      .soft(
        await db.shareLink.count({
          where: { tokenHash: shareSecretHash(DEV_SHARE_TOKEN) },
        })
      )
      .toBe(1);
    expect.soft(DEV_SHARE_TOKEN).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // a second run gives the same data set
    const snapshot = async () => ({
      locations: await db.location.findMany({
        orderBy: { id: "asc" },
        select: { title_de: true, lat: true, status: true },
      }),
      events: await db.event.findMany({
        orderBy: { id: "asc" },
        select: { title_de: true, status: true, firstEventDate: true },
      }),
      published: await db.location.count({
        where: { status: PublishStatus.PUBLISHED },
      }),
    });
    const before = await snapshot();
    await runSeed(["--reset", "--skip-image-conversion"]);
    expect.soft(await snapshot()).toEqual(before);
  }, 900_000);
});
