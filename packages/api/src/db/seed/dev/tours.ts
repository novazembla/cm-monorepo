/**
 * Tours of the dev seed: 9 feature tours ("Tour: 3 stops") and 6 realistic ones, 15 in total.
 * The path is stored as the admin path editor stores it: a FeatureCollection with one LineString.
 */
import { PublishStatus } from "@culturemap/core";

import { distanceM, p } from "./lib.js";
import { FILLERS } from "./data/locations.js";
import { createTour, createTourStop } from "./index.js";
import type { SeedContext } from "./index.js";

type Point = { lat: number; lng: number };

const pathThrough = (points: Point[]) => ({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "id-1",
      properties: { type: "polyline", options: { weight: 2, color: "black" } },
      geometry: {
        type: "LineString",
        coordinates: points.map((x) => [x.lng, x.lat]),
      },
    },
  ],
});

/** `n` points along the stops (straight segments, evenly filled), for "Tour: long path". */
function densify(points: Point[], n: number): Point[] {
  const out: Point[] = [];
  const per = Math.max(1, Math.floor(n / Math.max(1, points.length - 1)));
  for (let i = 0; i < points.length - 1; i++)
    for (let k = 0; k < per; k++) {
      const f = k / per;
      out.push({
        lat: +(points[i].lat + (points[i + 1].lat - points[i].lat) * f).toFixed(
          6
        ),
        lng: +(points[i].lng + (points[i + 1].lng - points[i].lng) * f).toFixed(
          6
        ),
      });
    }
  out.push(points[points.length - 1]);
  return out;
}

const km = (points: Point[]) => {
  let m = 0;
  for (let i = 1; i < points.length; i++)
    m += distanceM(points[i - 1], points[i]);
  return (m / 1000).toFixed(1).replace(".", ",");
};

const fillerKey = (de: string) => {
  const i = FILLERS.findIndex((f) => f.name.de === de);
  if (i < 0) throw new Error(`[dev-seed] no filler location "${de}"`);
  return `filler-${i}`;
};

export async function seedTours(
  ctx: SeedContext
): Promise<{ id: number; title: { de: string; en: string } }> {
  const { users } = ctx;
  let order = 0;
  let highlight: { id: number; title: { de: string; en: string } } | undefined;

  const tour = async (
    key: string,
    title: { de: string; en: string },
    stopKeys: string[],
    o: {
      status?: number;
      ownerId?: number;
      teaser?: { de: string; en: string };
      description?: { de: string; en: string };
      heroPhoto?: number;
      longPath?: boolean;
      full?: boolean;
      deOnly?: boolean;
    } = {}
  ) => {
    const points = stopKeys
      .map((k) => ctx.locations[k])
      .filter((l) => l.lat != null)
      .map((l) => ({ lat: l.lat!, lng: l.lng! }));
    const path = o.longPath ? densify(points, 200) : points;
    const distance = km(points);
    const minutes = Math.max(
      30,
      Math.round(stopKeys.length * 20 + Number(distance.replace(",", ".")) * 15)
    );
    const duration = {
      de: `ca. ${Math.round(minutes / 15) * 15} Minuten`,
      en: `about ${Math.round(minutes / 15) * 15} minutes`,
    };
    const enOff = o.deOnly ? { en: "" } : {};
    const ownerId = o.ownerId ?? users.editor.id;
    order += 1;
    const id = await createTour(ctx, {
      key,
      title: { ...title, ...enOff },
      teaser: o.teaser ? { ...o.teaser, ...enOff } : undefined,
      description: o.description ? { ...o.description, ...enOff } : undefined,
      metaDesc: o.full
        ? {
            de: `${title.de}: Rundgang durch Lichtenberg.`,
            en: `${title.en}: a walk through Lichtenberg.`,
          }
        : undefined,
      duration: { ...duration, ...enOff },
      distance: { de: `${distance} km`, en: o.deOnly ? "" : `${distance} km` },
      status: o.status,
      ownerId,
      orderNumber: order,
      heroPhoto: o.heroPhoto,
      path: points.length ? pathThrough(path) : {},
    });
    for (const [i, k] of stopKeys.entries()) {
      const loc = ctx.locations[k];
      await createTourStop(ctx, {
        tourId: id,
        number: i + 1,
        locationKey: k,
        ownerId,
        title: {
          de: loc.name.de || loc.name.en,
          en: o.deOnly ? "" : loc.name.en || loc.name.de,
        },
        teaser: {
          de: `Station ${i + 1}: ${loc.name.de || loc.name.en}`,
          en: o.deOnly ? "" : `Stop ${i + 1}: ${loc.name.en || loc.name.de}`,
        },
        description:
          o.full || i % 2 === 0
            ? {
                de: p(
                  `Hier lohnt sich ein genauer Blick. ${
                    loc.name.de
                  } ist Station ${i + 1} des Rundgangs.`
                ),
                en: o.deOnly
                  ? ""
                  : p(
                      `Worth a closer look. ${loc.name.en} is stop ${
                        i + 1
                      } of the walk.`
                    ),
              }
            : undefined,
        heroPhoto:
          o.full || i % 3 === 0
            ? ctx.rng.int(0, ctx.manifest.length - 1)
            : undefined,
        galleryPhotos:
          o.full && i === 0
            ? [
                ctx.rng.int(0, ctx.manifest.length - 1),
                ctx.rng.int(0, ctx.manifest.length - 1),
              ]
            : undefined,
      });
    }
    return { id, title };
  };

  const t = (label: string) => ({
    de: `Tour: ${label} (DE)`,
    en: `Tour: ${label} (EN)`,
  });
  const parkaue = [
    "Skulptur „Oskar“",
    "Gedenkrelief Harro Schulze-Boysen",
    "Schmuckvase an der Mildred-Harnack-Schule",
    "Graffitimauer im Stadtpark",
    "Mosaik an der Parkaue",
    "Brunnen an der Parkaue",
  ].map(fillerKey);
  const weitling = [
    "Galerie Weitling",
    "Kiezladen Weitlingkiez",
    "Wandbild Weitlingstraße",
    "Erlöserkirche Lichtenberg",
    "Druckwerkstatt Türrschmidt",
    "Atelierhaus Lückstraße",
  ].map(fillerKey);

  // feature tours
  highlight = await tour(
    "complete",
    t("complete"),
    [
      fillerKey("Erlöserkirche Lichtenberg"),
      fillerKey("Stasi-Museum"),
      "venue-37051",
      fillerKey("Dorfkirche Lichtenberg"),
    ],
    {
      full: true,
      heroPhoto: 0,
      teaser: {
        de: "Jedes Feld ausgefüllt: Teaser, Beschreibung, Dauer, Strecke, Bilder, Stationen mit Bildern.",
        en: "Every field filled in: teaser, description, duration, distance, images, stops with images.",
      },
      description: {
        de: p("Eine Tour, bei der jedes Feld ausgefüllt ist."),
        en: p("A tour with every field filled in."),
      },
    }
  );
  await tour("noStops", t("no stops"), [], {
    teaser: { de: "Noch ohne Stationen.", en: "No stops yet." },
  });
  await tour(
    "threeStops",
    t("3 stops"),
    ["feature-usedByTourStop", parkaue[0], parkaue[1]],
    { heroPhoto: 11 }
  );
  await tour("twelveStops", t("12 stops"), [...weitling, ...parkaue], {
    heroPhoto: 2,
  });
  await tour(
    "sharedLocation",
    t("stops share a location"),
    [parkaue[2], "venue-18489", parkaue[2], "venue-18489"],
    {
      description: {
        de: p("Zwei Stationen dieser Tour liegen am selben Ort."),
        en: p("Two stops of this tour are at the same location."),
      },
    }
  );
  await tour("draft", t("draft"), [weitling[0], weitling[1]], {
    status: PublishStatus.DRAFT,
  });
  await tour("trashed", t("trashed"), [weitling[2], weitling[3]], {
    status: PublishStatus.TRASHED,
  });
  await tour(
    "longPath",
    t("long path"),
    [
      "venue-38116",
      fillerKey("Kulturverein Fennpfuhl"),
      "venue-36866",
      fillerKey("Naturhof Malchow"),
    ],
    { longPath: true }
  );
  await tour("deOnly", t("DE only"), [parkaue[3], parkaue[4]], {
    deOnly: true,
  });

  // realistic tours
  await tour(
    "parkaue",
    {
      de: "Kunst im Stadtraum rund um die Parkaue",
      en: "Public Art around the Parkaue",
    },
    parkaue,
    {
      heroPhoto: 8,
      teaser: {
        de: "Skulpturen, Reliefs und Graffiti zwischen Stadtpark und Rathaus.",
        en: "Sculptures, reliefs and graffiti between the city park and the town hall.",
      },
      description: {
        de: p("Ein kurzer Spaziergang zu Kunstwerken im öffentlichen Raum."),
        en: p("A short walk to works of art in public space."),
      },
    }
  );
  await tour(
    "weitlingkiez",
    { de: "Den Weitlingkiez entdecken", en: "Discovering the Weitlingkiez" },
    weitling,
    {
      heroPhoto: 17,
      teaser: {
        de: "Galerien, Werkstätten und eine Kirche im Kiez am Bahnhof Lichtenberg.",
        en: "Galleries, workshops and a church near Lichtenberg station.",
      },
    }
  );
  await tour(
    "bibliotheken",
    { de: "Bibliotheken in Lichtenberg", en: "Libraries in Lichtenberg" },
    ["venue-38117", "venue-38116", "venue-38118", "venue-36866"],
    {
      teaser: {
        de: "Vier Stadtteilbibliotheken von Fennpfuhl bis Hohenschönhausen.",
        en: "Four district libraries from Fennpfuhl to Hohenschönhausen.",
      },
    }
  );
  await tour(
    "erinnerung",
    {
      de: "Erinnerungsorte in Lichtenberg",
      en: "Places of Remembrance in Lichtenberg",
    },
    [fillerKey("Stasi-Museum"), parkaue[1], "venue-40491", "venue-49107"],
    {
      heroPhoto: 14,
      teaser: {
        de: "Vom Stasi-Museum bis zum Museum Berlin-Karlshorst.",
        en: "From the Stasi Museum to the Museum Berlin-Karlshorst.",
      },
    }
  );
  await tour(
    "friedrichsfelde",
    {
      de: "Von Friedrichsfelde nach Karlshorst",
      en: "From Friedrichsfelde to Karlshorst",
    },
    [
      fillerKey("Schloss Friedrichsfelde"),
      fillerKey("Dorfkirche Friedrichsfelde"),
      fillerKey("Hochschule für Technik und Wirtschaft, Campus Treskowallee"),
      "venue-42652",
    ],
    {
      heroPhoto: 33,
      teaser: {
        de: "Schloss, Dorfkirche und Kulturhaus im Südosten des Bezirks.",
        en: "Palace, village church and Kulturhaus in the south-east of the district.",
      },
    }
  );
  await tour(
    "kirchen",
    { de: "Kirchen im Bezirk", en: "Churches in the District" },
    [
      fillerKey("Dorfkirche Lichtenberg"),
      fillerKey("St. Mauritius"),
      fillerKey("Erlöserkirche Lichtenberg"),
      fillerKey("Taborkirche Hohenschönhausen"),
    ],
    {
      ownerId: users.u27.id,
      status: PublishStatus.FORREVIEW,
    }
  );

  return highlight!;
}
