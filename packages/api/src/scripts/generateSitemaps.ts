// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import { PublishStatus } from "@culturemap/core";
import { sitemap } from "xast-util-sitemap";
import { toXml } from "xast-util-to-xml";
import {
  daoSharedGetTranslatedSelectColumns,
  publicTourStops,
  publicTourStopsWhere,
  startOfBerlinDay,
  tourStopOrderBy,
} from "../dao/index.js";
import path from "node:path";
import fs from "node:fs";

import { getApiConfig } from "../config/index.js";
import type { ApiPrismaClient } from "../db/client.js";
import { createPrismaClient } from "../db/client.js";
import { ensureDir, runJobCli } from "./lib/jobRun.js";

const SITEMAP_SIZE = 1000;

/** A row of a sitemap query: the translated slug columns come from a computed select. */
type SitemapItem = { id: number; slug_de: string; slug_en: string };
type SitemapTour = SitemapItem & {
  tourStops: Parameters<typeof publicTourStops>[0];
};

/** Delete step, exported so it can be called on its own: removes every file in `folder` except index.html. */
export const removeOldSitemaps = (folder: string) => {
  console.log("Sitemap(s): removing old sitemaps");
  const filenames = fs.readdirSync(folder);

  filenames.forEach((file) => {
    if ([".", "..", "index.html"].includes(file)) return;

    fs.unlinkSync(path.join(folder, file));
  });
};

/** Build step, exported so it can be called on its own: writes the sitemaps and sitemap_index.xml into `folder`. */
export const buildSitemaps = async (
  folder: string,
  prisma: ApiPrismaClient
) => {
  const apiConfig = getApiConfig();

  const sitemapIndexUrls = [];

  let count = await prisma.page.count({
    where: {
      status: PublishStatus.PUBLISHED,
    },
  });

  if (count > 0) {
    let processedCount = 0;
    let lastId = 0;
    let currentFileIndex = 1;

    while (processedCount < count) {
      const items = (await prisma.page.findMany({
        take: SITEMAP_SIZE,
        where: {
          status: PublishStatus.PUBLISHED,
          id: {
            gt: lastId,
          },
        },
        orderBy: [
          {
            id: "asc",
          },
        ],
        select: {
          id: true,
          ...daoSharedGetTranslatedSelectColumns(["slug"]),
        },
      })) as SitemapItem[];

      if (items?.length) {
        processedCount += items.length;

        const filename = `sitemap_pages_${currentFileIndex}.xml`;
        const fullpath = `${folder}/${filename}`;

        const tree = sitemap([
          {
            url: `${apiConfig.baseUrl.frontend}`,
            lang: "de",
            alternate: {
              en: `${apiConfig.baseUrl.frontend}/en`,
            },
          },
          ...items.map((item) => ({
            url: `${apiConfig.baseUrl.frontend}/seite/${item.slug_de}`,
            lang: "de",
            alternate: {
              en: `${apiConfig.baseUrl.frontend}/en/page/${item.slug_en}`,
            },
          })),
        ]);

        fs.writeFileSync(fullpath, toXml(tree));

        sitemapIndexUrls.push(`${apiConfig.baseUrl.api}/sitemap/${filename}`);
        currentFileIndex += 1;
        lastId = items[items.length - 1].id;
      } else {
        break;
      }
    }
    console.log(`Sitemap(s): created sitemap(s) for ${count} pages`);
  }

  count = await prisma.location.count({
    where: {
      status: PublishStatus.PUBLISHED,
    },
  });

  if (count > 0) {
    let processedCount = 0;
    let lastId = 0;
    let currentFileIndex = 1;

    while (processedCount < count) {
      const items = (await prisma.location.findMany({
        take: SITEMAP_SIZE,
        where: {
          status: PublishStatus.PUBLISHED,
          id: {
            gt: lastId,
          },
        },
        orderBy: [
          {
            id: "asc",
          },
        ],
        select: {
          id: true,
          ...daoSharedGetTranslatedSelectColumns(["slug"]),
        },
      })) as SitemapItem[];

      if (items?.length) {
        processedCount += items.length;

        const filename = `sitemap_locations_${currentFileIndex}.xml`;
        const fullpath = `${folder}/${filename}`;

        const tree = sitemap(
          items.map((item) => ({
            url: `${apiConfig.baseUrl.frontend}/ort/${item.slug_de}`,
            lang: "de",
            alternate: {
              en: `${apiConfig.baseUrl.frontend}/en/location/${item.slug_en}`,
            },
          }))
        );

        fs.writeFileSync(fullpath, toXml(tree));

        sitemapIndexUrls.push(`${apiConfig.baseUrl.api}/sitemap/${filename}`);
        currentFileIndex += 1;
        lastId = items[items.length - 1].id;
      } else {
        break;
      }
    }
    console.log(`Sitemap(s): created sitemap(s) for ${count} locations`);
  }

  // an event is listed until its last day is over in Berlin
  const eventsListed = {
    status: PublishStatus.PUBLISHED,
    OR: [
      { lastEventDate: null },
      { lastEventDate: { gte: startOfBerlinDay() } },
    ],
  };

  count = await prisma.event.count({
    where: eventsListed,
  });

  if (count > 0) {
    let processedCount = 0;
    let lastId = 0;
    let currentFileIndex = 1;

    while (processedCount < count) {
      const items = (await prisma.event.findMany({
        take: SITEMAP_SIZE,
        where: {
          ...eventsListed,
          id: {
            gt: lastId,
          },
        },
        orderBy: [
          {
            id: "asc",
          },
        ],
        select: {
          id: true,
          ...daoSharedGetTranslatedSelectColumns(["slug"]),
        },
      })) as SitemapItem[];

      if (items?.length) {
        processedCount += items.length;

        const filename = `sitemap_events_${currentFileIndex}.xml`;
        const fullpath = `${folder}/${filename}`;

        const tree = sitemap(
          items.map((item) => ({
            url: `${apiConfig.baseUrl.frontend}/veranstaltung/${item.slug_de}`,
            lang: "de",
            alternate: {
              en: `${apiConfig.baseUrl.frontend}/en/event/${item.slug_en}`,
            },
          }))
        );

        fs.writeFileSync(fullpath, toXml(tree));

        sitemapIndexUrls.push(`${apiConfig.baseUrl.api}/sitemap/${filename}`);
        currentFileIndex += 1;
        lastId = items[items.length - 1].id;
      } else {
        break;
      }
    }
    console.log(`Sitemap(s): created sitemap(s) for ${count} events`);
  }

  count = await prisma.tour.count({
    where: {
      status: PublishStatus.PUBLISHED,
    },
  });

  if (count > 0) {
    let processedCount = 0;
    let lastId = 0;
    let currentFileIndex = 1;

    while (processedCount < count) {
      const items = (await prisma.tour.findMany({
        take: SITEMAP_SIZE,
        where: {
          status: PublishStatus.PUBLISHED,
          id: {
            gt: lastId,
          },
        },
        orderBy: [
          {
            id: "asc",
          },
        ],
        select: {
          id: true,
          ...daoSharedGetTranslatedSelectColumns(["slug"]),
        },
      })) as SitemapItem[];

      if (items?.length) {
        processedCount += items.length;

        let filename = `sitemap_tours_${currentFileIndex}.xml`;
        let fullpath = `${folder}/${filename}`;

        let tree = sitemap(
          items.map((item) => ({
            url: `${apiConfig.baseUrl.frontend}/tour/${item.slug_de}`,
            lang: "de",
            alternate: {
              en: `${apiConfig.baseUrl.frontend}/en/tour/${item.slug_en}`,
            },
          }))
        );

        fs.writeFileSync(fullpath, toXml(tree));

        sitemapIndexUrls.push(`${apiConfig.baseUrl.api}/sitemap/${filename}`);

        filename = `sitemap_tours_intro_${currentFileIndex}.xml`;
        fullpath = `${folder}/${filename}`;

        tree = sitemap(
          items.map((item) => ({
            url: `${apiConfig.baseUrl.frontend}/tour/${item.slug_de}/0`,
            lang: "de",
            alternate: {
              en: `${apiConfig.baseUrl.frontend}/en/tour/${item.slug_en}/0`,
            },
          }))
        );

        fs.writeFileSync(fullpath, toXml(tree));

        sitemapIndexUrls.push(`${apiConfig.baseUrl.api}/sitemap/${filename}`);

        currentFileIndex += 1;
        lastId = items[items.length - 1].id;
      } else {
        break;
      }
    }
    console.log(`Sitemap(s): created sitemap(s) for ${count} tours`);
  }

  // the stop URLs follow the public numbering of a tour: stops at published
  // locations only, numbered 1..n
  const stopUrls: { de: string; en: string }[] = [];
  let lastTourId = 0;

  for (;;) {
    const tours = (await prisma.tour.findMany({
      take: SITEMAP_SIZE,
      where: {
        status: PublishStatus.PUBLISHED,
        id: {
          gt: lastTourId,
        },
      },
      orderBy: [
        {
          id: "asc",
        },
      ],
      select: {
        id: true,
        ...daoSharedGetTranslatedSelectColumns(["slug"]),
        tourStops: {
          where: publicTourStopsWhere,
          orderBy: tourStopOrderBy,
          select: {
            id: true,
            number: true,
            location: { select: { status: true } },
          },
        },
      },
    })) as SitemapTour[];

    if (!tours.length) break;

    for (const tour of tours) {
      for (const stop of publicTourStops(tour.tourStops)) {
        stopUrls.push({
          de: `${apiConfig.baseUrl.frontend}/tour/${tour.slug_de}/${stop.number}`,
          en: `${apiConfig.baseUrl.frontend}/en/tour/${tour.slug_en}/${stop.number}`,
        });
      }
    }

    lastTourId = tours[tours.length - 1].id;
  }

  for (let from = 0; from < stopUrls.length; from += SITEMAP_SIZE) {
    const filename = `sitemap_tours_stops_${from / SITEMAP_SIZE + 1}.xml`;
    const fullpath = `${folder}/${filename}`;

    const tree = sitemap(
      stopUrls.slice(from, from + SITEMAP_SIZE).map((url) => ({
        url: url.de,
        lang: "de",
        alternate: {
          en: url.en,
        },
      }))
    );

    fs.writeFileSync(fullpath, toXml(tree));

    sitemapIndexUrls.push(`${apiConfig.baseUrl.api}/sitemap/${filename}`);
  }

  if (stopUrls.length)
    console.log(
      `Sitemap(s): created sitemap(s) for ${stopUrls.length} tour stops`
    );

  const sitemapIndexXml = `
    <?xml version="1.0" encoding="UTF-8"?>
    <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${sitemapIndexUrls
      .map(
        (url: string) =>
          `<sitemap>
        <loc>${url}</loc>
        <lastmod>${new Date().toISOString()}</lastmod>
      </sitemap>`
      )
      .join("")}
    </sitemapindex>`;

  console.log("Sitemap(s): writing sitemaps_index.xml");
  fs.writeFileSync(
    `${folder}/sitemap_index.xml`,
    sitemapIndexXml.trim().replace(/\n/g, "")
  );
};

const doChores = async () => {
  const apiConfig = getApiConfig();
  let prisma: ApiPrismaClient | null = null;

  const folder = `${apiConfig.baseDir}/${apiConfig.publicDir}/sitemap`;
  // the new sitemaps are built next to the old ones and swapped in when they are complete
  const building = `${folder}.building`;
  const replaced = `${folder}.replaced`;

  try {
    console.log("Sitemap(s): starting generation");
    ensureDir(path.dirname(folder));
    // a run that died during the swap left the old sitemaps as the backup: they come back
    // when the folder is gone, else the backup is no longer needed
    if (!fs.existsSync(folder) && fs.existsSync(replaced))
      fs.renameSync(replaced, folder);
    fs.rmSync(replaced, { recursive: true, force: true });
    fs.rmSync(building, { recursive: true, force: true });
    ensureDir(building);
    removeOldSitemaps(building);

    prisma = createPrismaClient({ connectionLimit: 1 });

    await buildSitemaps(building, prisma);

    // the folder also holds files that are not sitemaps (index.html)
    const kept = path.join(folder, "index.html");
    if (fs.existsSync(kept))
      fs.copyFileSync(kept, path.join(building, "index.html"));

    if (fs.existsSync(folder)) fs.renameSync(folder, replaced);
    try {
      fs.renameSync(building, folder);
    } catch (err) {
      if (fs.existsSync(replaced)) fs.renameSync(replaced, folder);
      throw err;
    }
    fs.rmSync(replaced, { recursive: true, force: true });

    console.log("Sitemap(s): generated");
  } catch (err) {
    console.error(err);
    // a build that failed leaves the sitemaps in place; its half-built copy goes
    fs.rmSync(building, { recursive: true, force: true });
    throw err;
  } finally {
    if (prisma) {
      await prisma.$disconnect();
      console.log("Prisma client disconnected");
    }
  }
};

export const run = runJobCli(import.meta.url, "generateSitemaps", doChores);
export { run as generateSitemaps };
