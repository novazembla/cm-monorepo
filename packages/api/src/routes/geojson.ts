import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import NodeCache from "node-cache";

import { logger } from "../services/serviceLogging.js";

import { ApiError } from "../utils/index.js";
import {
  PublishStatus,
  defineAbilityFor,
  defineSystemAbility,
} from "@culturemap/core";

import {
  daoEvent,
  daoEventCurrentWhere,
  daoLocation,
  daoTerm,
  daoSharedGetTranslatedSelectColumns,
  daoSharedMapTranslatedColumnsInRowToJson,
} from "../dao/index.js";
import { byIdOrder } from "../dao/order.js";
import type { Where } from "../dao/ability.js";
import type { Row } from "../dao/model.js";
import { getApiConfig } from "../config/index.js";
import { getSettings } from "../services/serviceSetting.js";
import { settingId } from "../utils/settings.js";
import { locationMapPoint } from "../utils/geocoding/index.js";

type PinTerm = { id: number; color: string };

type LocationPinRow = Row & {
  id: number;
  lat?: number | null;
  lng?: number | null;
  primaryTerms: PinTerm[];
  terms: PinTerm[];
};

type EventPinRow = Row & {
  id: number;
  lat?: number | null;
  lng?: number | null;
  firstEventDate?: Date | null;
  lastEventDate?: Date | null;
};

// as the creation of the GEOJSON containing all for 10 minutes
const GEOJSON_CACHE_KEY = "geojson-cache";
const GEOJSON_CACHE_EXPIRATION = 600;
const geoJSONCache = new NodeCache({
  stdTTL: GEOJSON_CACHE_EXPIRATION,
  useClones: false,
});

export const getGeoJson = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const config = getApiConfig();

  try {
    try {
      let isDrillDown = false;
      const and = req?.query?.and === "1";
      const s = req?.query?.s ?? "";
      const termTexts =
        typeof req?.query?.terms === "string"
          ? req.query.terms
              .split(",")
              .map((t: string) => t.trim())
              .filter((t: string) => t !== "")
          : [];
      const terms: number[] = termTexts.map((t: string) => Number(t));

      if (!terms.every((t) => Number.isInteger(t)))
        throw new ApiError(httpStatus.BAD_REQUEST, "Invalid term id");

      // the same filter for both kinds: the text, the terms, and how they combine
      const buildWhere = (
        base: Where[],
        anyTerms: (ids: number[]) => Where,
        oneTerm: (id: number) => Where
      ) => {
        const subWhere: Where[] = [];

        if (typeof s === "string" && s.trim() !== "") {
          subWhere.push({
            fullText: {
              contains: s.trim(),
              mode: "insensitive",
            },
          });
        }

        if (terms.length > 0) {
          if (and) {
            // every term has to be on the pin
            subWhere.push(...terms.map(oneTerm));
          } else {
            subWhere.push(anyTerms(terms));
          }
        }

        if (!subWhere.length) return base;
        if (and) return [...base, ...subWhere];
        return [...base, { OR: subWhere }];
      };

      if ((typeof s === "string" && s.trim() !== "") || terms.length > 0) {
        isDrillDown = true;
      }

      res.set("Cache-control", `public, max-age=${GEOJSON_CACHE_EXPIRATION}`);

      if (!isDrillDown && geoJSONCache.has(GEOJSON_CACHE_KEY)) {
        res.json(geoJSONCache.get(GEOJSON_CACHE_KEY));
      } else {
        // the map shows what any visitor may see
        const locations = await daoLocation.query<LocationPinRow>(
          defineAbilityFor(null),
          {
            unbounded: true,
            where: {
              AND: buildWhere(
                [{ status: PublishStatus.PUBLISHED }],
                (ids) => ({ terms: { some: { id: { in: ids } } } }),
                (id) => ({ terms: { some: { id } } })
              ),
            },
            select: {
              id: true,
              lat: true,
              lng: true,
              ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
              terms: {
                orderBy: byIdOrder,
                select: {
                  id: true,
                  hasReducedVisibility: true,
                  color: true,
                  colorDark: true,
                },
                take: 1,
              },
              primaryTerms: {
                orderBy: byIdOrder,
                select: {
                  id: true,
                  color: true,
                  colorDark: true,
                },
                take: 1,
              },
            },
            orderBy: [
              {
                id: "asc",
              },
            ],
          }
        );

        // the term that names a place of an event: its colour is the events' pin colour
        const settings = await getSettings("settings");
        const placeTermId = settingId(settings?.eventPlaceTermId);
        const accessibilityTaxonomyId = settingId(
          settings?.taxMapping?.accessibility
        );
        const placeTerm =
          placeTermId === null
            ? null
            : ((
                await daoTerm.query<Row & { id: number; color: unknown }>(
                  defineAbilityFor(null),
                  {
                    where: { id: placeTermId },
                    select: { id: true, color: true },
                    pageIndex: 0,
                    pageSize: 1,
                  }
                )
              )?.[0] ?? null);
        const eventColor =
          typeof placeTerm?.color === "string" && placeTerm.color.trim()
            ? placeTerm.color.trim()
            : config.eventPinColor;

        // an event's terms: its place terms, the place term (every event with an own
        // place has it) and its accessibility terms
        const eventHasTerm = (id: number) => {
          if (id === placeTermId) return { hasOwnPlace: true };

          return {
            OR: [
              { placeTerms: { some: { id } } },
              ...(accessibilityTaxonomyId === null
                ? []
                : [
                    {
                      terms: {
                        some: { id, taxonomyId: accessibilityTaxonomyId },
                      },
                    },
                  ]),
            ],
          };
        };

        // The filter on the own place and its terms is not one a visitor may send, so the
        // server asks as itself; what it asks for is only what any visitor may see
        // (published, current, an own place) and it selects public columns only.
        const events = await daoEvent.query<EventPinRow>(
          defineSystemAbility(),
          {
            unbounded: true,
            where: {
              AND: buildWhere(
                [daoEventCurrentWhere(), { hasOwnPlace: true }],
                (ids) => ({ OR: ids.map(eventHasTerm) }),
                eventHasTerm
              ),
            },
            select: {
              id: true,
              lat: true,
              lng: true,
              firstEventDate: true,
              lastEventDate: true,
              ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
            },
            orderBy: [
              {
                id: "asc",
              },
            ],
          }
        );

        const eventFeatures = (events ?? []).flatMap((evt) => {
          // an own place without a point is left off the map
          const point = locationMapPoint(evt);
          if (!point) return [];

          return [
            {
              type: "Feature",
              geometry: {
                coordinates: [point.lng, point.lat],
                type: "Point",
              },
              properties: {
                id: `evt-${evt.id}`,
                type: "event",
                color: eventColor,
                primaryTermId: placeTerm?.id ?? null,
                slug: daoSharedMapTranslatedColumnsInRowToJson(evt, "slug"),
                title: daoSharedMapTranslatedColumnsInRowToJson(evt, "title"),
                firstEventDate: evt.firstEventDate?.toISOString() ?? null,
                lastEventDate: evt.lastEventDate?.toISOString() ?? null,
              },
            },
          ];
        });

        const geoJson = {
          type: "FeatureCollection",
          features: (locations?.length > 0
            ? locations.flatMap((loc) => {
                // a location without coordinates is left off the map
                const point = locationMapPoint(loc);
                if (!point) return [];

                let color = null;
                let termId = null;

                // TODO: this should also take multiple primary terms into account ...
                if ((loc?.primaryTerms?.length ?? 0) > 0) {
                  termId = loc?.primaryTerms[0].id;
                  color = loc?.primaryTerms[0].color.trim()
                    ? loc?.primaryTerms[0].color.trim()
                    : config.defaultPinColor;
                } else if ((loc?.terms?.length ?? 0) > 0) {
                  termId = loc?.terms[0].id;
                  color = loc?.terms[0].color.trim()
                    ? loc?.terms[0].color.trim()
                    : config.defaultPinColor;
                }

                return [
                  {
                    type: "Feature",
                    geometry: {
                      coordinates: [point.lng, point.lat],
                      type: "Point",
                    },
                    properties: {
                      id: `loc-${loc?.id}`,
                      type: "location",
                      color: color ?? config.defaultPinColor,
                      primaryTermId: termId,
                      slug: daoSharedMapTranslatedColumnsInRowToJson(
                        loc,
                        "slug"
                      ),
                      title: daoSharedMapTranslatedColumnsInRowToJson(
                        loc,
                        "title"
                      ),
                    },
                  },
                ];
              })
            : []
          ).concat(eventFeatures),
        };

        if (!isDrillDown) geoJSONCache.set(GEOJSON_CACHE_KEY, geoJson);
        res.json(geoJson);
      }
    } catch (err) {
      // a refused request keeps its own answer
      if (err instanceof ApiError && err.statusCode < 500) throw err;

      logger.error(err);
      throw new ApiError(
        httpStatus.INTERNAL_SERVER_ERROR,
        "Failed to generate GeoJson"
      );
    }
  } catch (err) {
    next(err);
  }
};

export default getGeoJson;
