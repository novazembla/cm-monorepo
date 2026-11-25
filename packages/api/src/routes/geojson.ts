import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import NodeCache from "node-cache";

import { logger } from "../services/serviceLogging.js";

import { ApiError } from "../utils/index.js";
import { PublishStatus, defineAbilityFor } from "@culturemap/core";

import {
  daoLocation,
  daoSharedGetTranslatedSelectColumns,
  daoSharedMapTranslatedColumnsInRowToJson,
} from "../dao/index.js";
import { getApiConfig } from "../config/index.js";
import { locationMapPoint } from "../utils/geocoding/index.js";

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
      let where: any = [
        {
          status: PublishStatus.PUBLISHED,
        },
      ];

      const and = req?.query?.and === "1" ? true : false;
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

      const subWhere: any[] = [];

      if (typeof s === "string" && s.trim() !== "") {
        isDrillDown = true;
        subWhere.push({
          fullText: {
            contains: s.trim(),
            mode: "insensitive",
          },
        });
      }

      if (terms.length > 0) {
        if (and) {
          // every term has to be on the location
          subWhere.push(
            ...terms.map((t) => ({
              terms: {
                some: {
                  id: t,
                },
              },
            }))
          );
        } else {
          subWhere.push({
            terms: {
              some: {
                id: {
                  in: terms,
                },
              },
            },
          });
        }
      }

      if (subWhere.length) {
        isDrillDown = true;
        if (and) {
          where = [...where, ...subWhere];
        } else {
          where.push({
            OR: subWhere,
          });
        }
      }

      res.set("Cache-control", `public, max-age=${GEOJSON_CACHE_EXPIRATION}`);

      if (!isDrillDown && geoJSONCache.has(GEOJSON_CACHE_KEY)) {
        res.json(geoJSONCache.get(GEOJSON_CACHE_KEY));
      } else {
        // the map shows what any visitor may see
        const locations = await daoLocation.query(defineAbilityFor(null), {
          unbounded: true,
          where: {
            AND: where,
          },
          select: {
            id: true,
            lat: true,
            lng: true,
            ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
            terms: {
              select: {
                id: true,
                hasReducedVisibility: true,
                color: true,
                colorDark: true,
              },
              take: 1,
            },
            primaryTerms: {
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
        });

        const geoJson = {
          type: "FeatureCollection",
          features:
            locations?.length > 0
              ? locations.flatMap((loc: any) => {
                  // a location without coordinates is left off the map
                  const point = locationMapPoint(loc);
                  if (!point) return [];

                  let color = null;
                  let termId = null;

                  // TODO: this should also take multiple primary terms into account ...
                  if (loc?.primaryTerms?.length > 0) {
                    termId = loc?.primaryTerms[0].id;
                    color = loc?.primaryTerms[0].color.trim()
                      ? loc?.primaryTerms[0].color.trim()
                      : config.defaultPinColor;
                  } else if (loc?.terms?.length > 0) {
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
              : [],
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
  } catch (err: any) {
    next(err);
  }
};

export default getGeoJson;
