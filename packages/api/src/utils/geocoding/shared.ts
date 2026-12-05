import type { ApiPrismaClient } from "../../db/client.js";
import { defineSystemAbility } from "@culturemap/core";
import { getApiConfig } from "../../config/index.js";
import { daoSettingGetByKey } from "../../dao/setting.js";
import type { CenterOfGravity } from "@culturemap/core";
import type { GeoLocation } from "../../types/index.js";
import { settingJson } from "../settings.js";
import type { GeocodingResult } from "./import.js";

/** the client is for callers that work on one of their own; without it the shared client is used */
export const geocodingGetCenterOfGravity = async (
  prisma?: ApiPrismaClient
): Promise<GeoLocation> => {
  const apiConfig = getApiConfig();

  const centerOfGravity = await daoSettingGetByKey(
    defineSystemAbility(),
    "centerOfGravity",
    prisma
  );

  const center: GeoLocation = {
    lat: undefined,
    lng: undefined,
  };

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

  const stored = settingJson<CenterOfGravity>(centerOfGravity);

  if (stored?.lat && stored?.lng) {
    center.lat = stored.lat;
    center.lng = stored.lng;
  } else {
    center.lat = (bounds[0][0] + bounds[1][0]) / 2;
    center.lng = (bounds[0][1] + bounds[1][1]) / 2;
  }

  return center;
};

export const geocodingGetBestMatchingLocation = (
  result: { count?: number; geojson?: GeocodingResult } | null | undefined,
  postCode: string | undefined
) => {
  let point: GeoLocation = {
    lat: undefined,
    lng: undefined,
  };

  if (
    result?.count &&
    Array.isArray(result?.geojson?.features) &&
    result?.geojson?.features.length > 0
  ) {
    let bestMatch = result.geojson.features[0];
    if (
      result.geojson.features.length > 1 &&
      postCode &&
      `${postCode}`.trim() !== ""
    ) {
      const firstPostCodeMatch = result.geojson.features.find((f) => {
        return (
          f?.properties?.postalCode &&
          `${f?.properties?.postalCode}`.trim() === postCode
        );
      });

      if (firstPostCodeMatch) bestMatch = firstPostCodeMatch;
    }

    if (bestMatch)
      point = {
        lng: bestMatch?.geometry?.coordinates[0],
        lat: bestMatch?.geometry?.coordinates[1],
      };
  }
  return point;
};
