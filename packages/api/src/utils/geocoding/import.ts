import type { ApiPrismaClient } from "../../db/client.js";
import {
  GeoCoderKomoot,
  GeoCoderHere,
  GeoCoderNominatim,
  geocodingGetCenterOfGravity,
} from "./index.js";
import type { Address, GeoLocation } from "../../types/index.js";
import {
  getApiConfig,
  type CulturemapGeoCodingScopes,
} from "../../config/index.js";

const distance = (p1: GeoLocation, p2: GeoLocation) => {
  const R = 6371; // Radius of the Earth in km
  const rlat1 = (p1.lat ?? 0) * (Math.PI / 180); // Convert degrees to radians
  const rlat2 = (p2.lat ?? 0) * (Math.PI / 180); // Convert degrees to radians
  const difflat = rlat2 - rlat1; // Radian difference (latitudes)
  const difflon = ((p2.lng ?? 0) - (p1.lng ?? 0)) * (Math.PI / 180); // Radian difference (longitudes)

  const d =
    2 *
    R *
    Math.asin(
      Math.sqrt(
        Math.sin(difflat / 2) * Math.sin(difflat / 2) +
          Math.cos(rlat1) *
            Math.cos(rlat2) *
            Math.sin(difflon / 2) *
            Math.sin(difflon / 2)
      )
    );
  return d;
};

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

/**
 * The answer of every geocoder client: GeoJSON points, each with a `title` property.
 * Plain JSON, because the import stores the candidates in a JSON column.
 */
export type GeocodingResult = {
  type: string;
  features: GeocodingFeature[];
  count?: number;
};

export type GeocodingFeature = {
  type: string;
  geometry?: { type: string; coordinates: number[] };
  properties: { [key: string]: JsonValue };
};

/**
 * Asks the geocoder the site config names for this use (`geoCodingProvider.autocomplete`
 * for the admin address search, `geoCodingProvider.import` for imports and suggestions).
 * An unknown provider name answers no features.
 */
export const geocodingQueryConfiguredProvider = async (
  use: CulturemapGeoCodingScopes,
  address: Address,
  prisma?: ApiPrismaClient
): Promise<GeocodingResult> => {
  const provider = getApiConfig().geoCodingProvider[use];
  if (provider === "here") return new GeoCoderHere().query(address, use);
  if (provider === "komoot") return new GeoCoderKomoot().query(address, prisma);
  if (provider === "nominatim")
    return new GeoCoderNominatim().query(address, use);
  return { features: [], type: "FeatureCollection" };
};

export const geocodingGetAddressCandidates = async (
  address: Address,
  prisma?: ApiPrismaClient
) => {
  const apiConfig = getApiConfig();
  let result = await geocodingQueryConfiguredProvider(
    "import",
    address,
    prisma
  );

  if (Array.isArray(result?.features) && result.features.length > 0) {
    const bounds = [
      [
        apiConfig?.mapOuterBounds?.[0].lat ?? 0,
        apiConfig?.mapOuterBounds?.[0].lng ?? 0,
      ],
      [
        apiConfig?.mapOuterBounds?.[1].lat ?? 0,
        apiConfig?.mapOuterBounds?.[1].lng ?? 0,
      ],
    ];

    const centerOfGravity = await geocodingGetCenterOfGravity(prisma);

    const features = result.features.reduce<GeocodingFeature[]>(
      (agg, item) => {
        if (
          item?.geometry?.coordinates &&
          item?.geometry?.type === "Point" &&
          // lng
          item?.geometry?.coordinates[0] >= bounds[0][1] &&
          item?.geometry?.coordinates[0] <= bounds[1][1] &&
          // lat
          item?.geometry?.coordinates[1] >= bounds[0][0] &&
          item?.geometry?.coordinates[1] <= bounds[1][0]
        ) {
          agg.push({
            ...item,
            properties: {
              ...item.properties,
              distance: distance(
                {
                  lng: item?.geometry?.coordinates[0],
                  lat: item?.geometry?.coordinates[1],
                },
                centerOfGravity
              ),
            },
          });
        }
        return agg;
      },

      []
    );

    if (features.length > 1) {
      features.sort((item, item2) => {
        const itemDistance = item.properties.distance as number;
        const item2Distance = item2.properties.distance as number;
        if (itemDistance < item2Distance) {
          return -1;
        }
        if (itemDistance > item2Distance) {
          return 1;
        }
        return 0;
      });
    }
    result = {
      ...result,
      features,
    };
  }

  return {
    geojson: result,
    count: Array.isArray(result?.features) ? result?.features?.length : 0,
  };
};
