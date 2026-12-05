import axios, { type AxiosResponse } from "axios";
import axiosRetry from "axios-retry";
import { cappedExponentialDelay, retryAfterDelay } from "../retryDelay.js";
import { safeGuardVariable } from "@culturemap/core";

import type { Address } from "../../types/index.js";
import type { GeocodingFeature, GeocodingResult } from "./import.js";
import logger from "../../services/serviceLogging.js";
import { getApiConfig } from "../../config/index.js";

axiosRetry(axios, { retries: 3, retryDelay: cappedExponentialDelay });

// Docs: https://developer.here.com/documentation/geocoding-search-api/dev_guide/topics/endpoint-geocode-brief.html
// resultTypes: place, locality, street, houseNumber, administrativeArea, addressBlock, intersection, postalCodePoint, chainQuery, categoryQuery.

/** The part of a Here geocode answer that is read. */
interface HereResponse {
  items?: {
    position?: { lat?: number; lng?: number };
    address?: Record<string, unknown>;
    title?: string;
    resultType?: string;
    houseNumberType?: string;
  }[];
}

export class GeoCoderHere {
  async query(
    address: Address,
    type: string = "autocomplete"
  ): Promise<GeocodingResult> {
    const apiConfig = getApiConfig();
    const apiKey = safeGuardVariable(
      logger,
      "string",
      process.env.HERE_API_KEY,
      "",
      "Error: missing/wrong .env config: HERE_API_KEY"
    );

    const client = axios.create({
      baseURL: getApiConfig().geoCodingBaseUrls.here,
    });
    axiosRetry(client, { retries: 3, retryDelay: retryAfterDelay });

    const result: GeocodingResult = { features: [], type: "FeatureCollection" };

    if (!address) return result;

    let query = "";
    if (type === "autocomplete") {
      if (address.street1 && address.street1.trim() !== "")
        query = `q=${encodeURIComponent(address.street1.trim())}`;
    } else {
      const queryParams = [];
      const streetParts = [];

      if (address.street1 && address.street1.trim() !== "")
        streetParts.push(address.street1.trim());

      if (address.street2 && address.street2.trim() !== "")
        streetParts.push(address.street2.trim());

      if (streetParts.length > 0)
        queryParams.push(
          `street=${encodeURIComponent(streetParts.join(", "))}`
        );

      if (address.houseNumber && address.houseNumber.trim() !== "")
        queryParams.push(
          `houseNumber=${encodeURIComponent(address.houseNumber.trim())}`
        );

      if (address.postCode && address.postCode.trim() !== "")
        queryParams.push(
          `postalCode=${encodeURIComponent(address.postCode.trim())}`
        );

      if (address.city && address.city.trim() !== "")
        queryParams.push(`city=${encodeURIComponent(address.city.trim())}`);

      if (address.state && address.state.trim() !== "")
        queryParams.push(`state=${encodeURIComponent(address.state.trim())}`);

      if (address.country && address.country.trim() !== "")
        queryParams.push(
          `country=${encodeURIComponent(address.country.trim())}`
        );

      query = `qq=${queryParams.join(";")}`;
    }

    try {
      if (query !== "") {
        await client
          .get(
            `geocode?${query}&limit=10&in=countryCode:${apiConfig.geoCodingRegions.join(
              ","
            )}&apiKey=${apiKey}`,
            {
              headers: { "User-Agent": "CultureMap 1.0" },
            }
          )
          .then((response: AxiosResponse<HereResponse>) => {
            if (response?.data?.items && Array.isArray(response?.data?.items)) {
              result.features = response.data.items.map(
                (item) =>
                  ({
                    type: "Feature",
                    geometry: {
                      coordinates: [
                        item?.position?.lng ?? 0.0,
                        item?.position?.lat ?? 0.0,
                      ],
                      type: "Point",
                    },
                    properties: {
                      ...item.address,
                      title: item.title,
                      resultType: item.resultType,
                      houseNumberType: item.houseNumberType,
                    },
                  }) as GeocodingFeature
              );
              result.count = result.features.length;
            }
          })
          .catch((err) => {
            throw err;
          });
        return result;
      }
    } catch (err) {
      const failure = err as { response?: { status?: unknown } };
      if (failure.response) {
        const status = parseInt(String(failure.response.status), 10);

        if (status >= 400) logger.error(err);
      }

      logger.debug(err);
    }

    return { features: [], type: "FeatureCollection" };
  }
}
