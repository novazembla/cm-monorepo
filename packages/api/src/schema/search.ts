import { z } from "zod";
import { PublishStatus, defineAbilityFor } from "@culturemap/core";

import {
  daoEvent,
  daoLocation,
  daoPage,
  daoSharedGetTranslatedSelectColumns,
  daoSharedMapTranslatedColumnsInRowToJson,
  daoTour,
  publicTourStopsWhere,
  daoEventCurrentWhere,
} from "../dao/index.js";
import { getApiConfig } from "../config/index.js";
import { parseOrReject } from "../dao/allowlist.js";
import { htmlToTrimmedString } from "../utils/index.js";
import { locationMapPoint } from "../utils/geocoding/index.js";

import { builder } from "./builder.js";
import { Image } from "./image.js";
import type { ImageShape } from "./image.js";
import { EventDate } from "./event.js";
import type { EventDateShape } from "./event.js";
import { Location } from "./location.js";
import type { LocationShape } from "./location.js";
import { GeoPoint } from "./shared.js";
import { Term } from "./term.js";
import type { TermShape } from "./term.js";
import { byIdOrder } from "../dao/order.js";
import type { Row } from "../dao/model.js";

const descriptionMaxLength = 300;

type MapPointRow = Row & {
  id: number;
  lat?: number | null;
  lng?: number | null;
};

type SearchEventRow = MapPointRow & {
  hasOwnPlace?: boolean | null;
  locations: (MapPointRow & LocationShape)[];
};

const asTrimmedText = (val: unknown) => {
  return htmlToTrimmedString(val, descriptionMaxLength);
};

/** One hit of the quick search; which fields are set depends on the module. */
interface SearchResultItemShape {
  id: number;
  type: string;
  title: unknown;
  slug: unknown;
  excerpt?: unknown;
  countTourStops?: number | null;
  dates?: EventDateShape[] | null;
  locations?: LocationShape[] | null;
  terms?: TermShape[] | null;
  primaryTerms?: TermShape[] | null;
  geopoint?: { lat?: number | null; lng?: number | null } | null;
  heroImage?: ImageShape | null;
}

interface SearchResultShape {
  module: string;
  totalCount: number;
  items?: SearchResultItemShape[] | null;
}

const SearchResultItem = builder
  .objectRef<SearchResultItemShape>("SearchResultItem")
  .implement({
    fields: (t) => ({
      id: t.exposeInt("id", { nullable: false }),
      type: t.exposeString("type", { nullable: false }),
      title: t.field({
        type: "JSON",
        nullable: false,
        resolve: (p) => p.title,
      }),
      slug: t.field({
        type: "JSON",
        nullable: false,
        resolve: (p) => p.slug,
      }),
      excerpt: t.expose("excerpt", { type: "JSON" }),
      countTourStops: t.exposeInt("countTourStops"),
      dates: t.field({
        type: [EventDate],
        nullable: { list: true, items: true },
        resolve: (p) => p.dates,
      }),
      locations: t.field({
        type: [Location],
        nullable: { list: true, items: true },
        resolve: (p) => p.locations,
      }),
      terms: t.field({
        type: [Term],
        nullable: { list: true, items: true },
        resolve: (p) => p.terms,
      }),
      primaryTerms: t.field({
        type: [Term],
        nullable: { list: true, items: true },
        resolve: (p) => p.primaryTerms,
      }),
      geopoint: t.field({ type: GeoPoint, resolve: (p) => p.geopoint }),
      heroImage: t.field({ type: Image, resolve: (p) => p.heroImage }),
    }),
  });

const SearchResult = builder
  .objectRef<SearchResultShape>("SearchResult")
  .implement({
    fields: (t) => ({
      module: t.exposeString("module", { nullable: false }),
      totalCount: t.exposeInt("totalCount", { nullable: false }),
      items: t.field({
        type: [SearchResultItem],
        nullable: { list: true, items: true },
        resolve: (p) => p.items,
      }),
    }),
  });

builder.queryFields((t) => ({
  quickSearch: t.field({
    type: [SearchResult],
    nullable: { list: true, items: true },
    args: {
      search: t.arg.string({ required: true }),
      lang: t.arg.string({ required: true }),
      termIds: t.arg({
        type: ["Int"],
        required: { list: false, items: false },
      }),
      modules: t.arg({
        type: ["String"],
        required: { list: false, items: false },
      }),
    },
    resolve: async (_root, args) => {
      // the language names the column to sort by: only an active one is a column
      parseOrReject(
        z.enum(getApiConfig().activeLanguages as [string, ...string[]]),
        args.lang,
        "lang"
      );

      const termIds = args.termIds?.filter(
        (id): id is number => typeof id === "number"
      );
      const withTerms = termIds?.length
        ? { terms: { some: { id: { in: termIds } } } }
        : {};

      const parsedQuery = args.search.trim().split(" ");
      const modules = args.modules ?? [];
      const result: SearchResultShape[] = [];
      const query =
        parsedQuery.length === 1
          ? {
              fullText: {
                contains: parsedQuery[0],
                mode: "insensitive" as const,
              },
            }
          : {
              OR: parsedQuery.map((contains) => ({
                fullText: {
                  contains,
                  mode: "insensitive" as const,
                },
              })),
            };
      if (modules.includes("location")) {
        const locations = await daoLocation.query<MapPointRow>(
          defineAbilityFor(null),
          {
            where: {
              status: PublishStatus.PUBLISHED,
              ...withTerms,
              ...query,
            },
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "slug",
                // "description",
              ]),
              lat: true,
              lng: true,
              // primaryTerms: {
              //   select: {
              //     id: true,
              //     ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              //     color: true,
              //     colorDark: true,
              //   },
              //   take: 1,
              //   where: {
              //     taxonomyId: parseInt(
              //       settings?.taxMapping?.typeOfInstitution ?? "0"
              //     ),
              //   },
              // },
              // terms: {
              //   select: {
              //     id: true,
              //     ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              //     color: true,
              //     colorDark: true,
              //   },
              //   take: 1,
              //   where: {
              //     taxonomyId: parseInt(
              //       settings?.taxMapping?.typeOfInstitution ?? "0"
              //     ),
              //   },
              // },
              // heroImage: {
              //   select: {
              //     id: true,
              //     status: true,
              //     meta: true,
              //     cropPosition: true,
              //   },
              // },
            },
            orderBy: {
              [`title_${args.lang}`]: "asc",
            },
            pageIndex: 0,
            pageSize: 25,
          }
        );

        if (locations && locations.length > 0) {
          const items = locations.flatMap((loc) => {
            // a location without coordinates is left out, as from the map data
            const point = locationMapPoint(loc);
            if (!point) return [];

            return [
              {
                id: loc.id,
                type: "location",
                title: daoSharedMapTranslatedColumnsInRowToJson(loc, "title"),
                // TODO: howto trim to 200 chars ...
                // excerpt: daoSharedMapTranslatedColumnsInRowToJson(
                //   loc,
                //   "description",
                //   asTrimmedText
                // ),
                slug: daoSharedMapTranslatedColumnsInRowToJson(loc, "slug"),
                geopoint: point,
                // primaryTerms: loc.primaryTerms,
                // terms: loc.terms,
                // heroImage:
                //   loc?.heroImage?.id && loc?.heroImage?.status === ImageStatus.READY
                //     ? loc?.heroImage
                //     : undefined,
              },
            ];
          });

          if (items.length > 0)
            result.push({
              module: "location",
              items,
              totalCount: items.length,
            });
        }
      }
      if (modules.includes("event")) {
        const events = await daoEvent.query<SearchEventRow>(
          defineAbilityFor(null),
          {
            where: {
              // an event stays until its last day is over in Berlin
              ...daoEventCurrentWhere(),
              ...withTerms,
              ...query,
            },
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "slug",
                "description",
              ]),
              hasOwnPlace: true,
              lat: true,
              lng: true,
              // heroImage: {
              //   select: {
              //     id: true,
              //     status: true,
              //     meta: true,
              //     cropPosition: true,
              //   },
              // },
              // dates: {
              //   select: {
              //     date: true,
              //     begin: true,
              //     end: true,
              //   },
              //   where: {
              //     date: {
              //       gt: new Date(new Date().setHours(0, 0, 0, 0)),
              //     },
              //   },
              //   orderBy: {
              //     date: "asc",
              //   },
              //   take: 1,
              // },
              locations: {
                select: {
                  id: true,
                  ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
                  lng: true,
                  lat: true,
                },
                where: {
                  status: PublishStatus.PUBLISHED,
                },
                orderBy: byIdOrder,
              },
            },
            orderBy: {
              [`title_${args.lang}`]: "asc",
            },
            pageIndex: 0,
            pageSize: 25,
          }
        );

        if (events && events.length > 0) {
          const items = events.map((evnt) => ({
            id: evnt.id,
            type: "event",
            title: daoSharedMapTranslatedColumnsInRowToJson(evnt, "title"),
            excerpt: daoSharedMapTranslatedColumnsInRowToJson(
              evnt,
              "description",
              asTrimmedText
            ),
            slug: daoSharedMapTranslatedColumnsInRowToJson(evnt, "slug"),
            // dates: evnt.dates,
            locations: evnt?.locations,
            // heroImage:
            //   evnt?.heroImage?.id &&
            //   evnt?.heroImage?.status === ImageStatus.READY
            //     ? evnt?.heroImage
            //     : undefined,
            // an own place on the map wins over the venue
            geopoint:
              (evnt.hasOwnPlace ? locationMapPoint(evnt) : null) ??
              ((evnt?.locations?.length ?? 0) > 0
                ? {
                    lat: evnt?.locations[0].lat,
                    lng: evnt?.locations[0].lng,
                  }
                : null),
          }));

          result.push({
            module: "event",
            items,
            totalCount: items.length,
          });
        }
      }
      if (modules.includes("page")) {
        const pages = await daoPage.query<Row & { id: number }>(
          defineAbilityFor(null),
          {
            where: {
              status: PublishStatus.PUBLISHED,
              ...query,
            },
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
              // heroImage: {
              //   select: {
              //     id: true,
              //     status: true,
              //     meta: true,
              //     cropPosition: true,
              //   },
              // },
            },
            orderBy: {
              [`title_${args.lang}`]: "asc",
            },
            pageIndex: 0,
            pageSize: 25,
          }
        );

        if (pages && pages.length > 0) {
          const items = pages.map((page) => ({
            id: page.id,
            type: "page",
            title: daoSharedMapTranslatedColumnsInRowToJson(page, "title"),
            slug: daoSharedMapTranslatedColumnsInRowToJson(page, "slug"),
            // excerpt: daoSharedMapTranslatedColumnsInRowToJson(
            //   page,
            //   "intro",
            //   asTrimmedText
            // ),
            //   heroImage:
            //     page?.heroImage?.id &&
            //     page?.heroImage?.status === ImageStatus.READY
            //       ? page?.heroImage
            //       : undefined,
          }));

          result.push({
            module: "page",
            items,
            totalCount: items.length,
          });
        }
      }
      if (modules.includes("tour")) {
        const tours = await daoTour.query<
          Row & { id: number; _count?: { tourStops?: number } }
        >(defineAbilityFor(null), {
          where: {
            status: PublishStatus.PUBLISHED,
            ...query,
          },
          select: {
            id: true,
            ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
            // heroImage: {
            //   select: {
            //     id: true,
            //     status: true,
            //     meta: true,
            //     cropPosition: true,
            //   },
            // },
            // orderNumber: true,
            _count: {
              select: { tourStops: { where: publicTourStopsWhere } },
            },
          },
          orderBy: {
            orderNumber: "asc",
          },
          pageIndex: 0,
          pageSize: 25,
        });

        if (tours && tours.length > 0) {
          const items = tours.map((tour) => ({
            id: tour.id,
            type: "tour",
            title: daoSharedMapTranslatedColumnsInRowToJson(tour, "title"),
            // teaser: daoSharedMapTranslatedColumnsInRowToJson(tour, "teaser"),
            slug: daoSharedMapTranslatedColumnsInRowToJson(tour, "slug"),
            // heroImage:
            //   tour?.heroImage?.id &&
            //   tour?.heroImage?.status === ImageStatus.READY
            //     ? tour?.heroImage
            //     : undefined,
            countTourStops: tour?._count?.tourStops,
          }));

          result.push({
            module: "tour",
            items,
            totalCount: items.length,
          });
        }
      }
      return result;
    },
  }),
}));
