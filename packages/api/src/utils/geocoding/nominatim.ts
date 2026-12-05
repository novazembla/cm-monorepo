import axios, { type AxiosResponse } from "axios";
import axiosRetry from "axios-retry";
import { cappedExponentialDelay, retryAfterDelay } from "../retryDelay.js";

import type { Address } from "../../types/index.js";
import type { GeocodingResult } from "./import.js";
import logger from "../../services/serviceLogging.js";
import { getApiConfig } from "../../config/index.js";

axiosRetry(axios, { retries: 3, retryDelay: cappedExponentialDelay });

// https://nominatim.org/release-docs/develop/api/Search/

export class GeoCoderNominatim {
  async query(
    address: Address,
    type: string = "autocomplete"
  ): Promise<GeocodingResult> {
    const client = axios.create({
      baseURL: getApiConfig().geoCodingBaseUrls.nominatim,
    });
    axiosRetry(client, { retries: 3, retryDelay: retryAfterDelay });

    let result: GeocodingResult = { features: [], type: "FeatureCollection" };
    if (!address) return result;

    const queryParams: Record<string, string> = {};
    if (type === "autocomplete") {
      if (address.street1 && address.street1.trim() !== "")
        queryParams.q = `${address.street1.trim()} berlin germany`;
    } else {
      let street = "";
      let houseNumber = "";

      if (address.houseNumber && address.houseNumber.trim() !== "") {
        houseNumber = address.houseNumber.trim();
      }

      if (address.street1 && address.street1.trim() !== "") {
        street = address.street1.trim();
      }

      if (address.street2 && address.street2.trim() !== "") {
        street = `${street}${
          street.length > 0 ? ", " : ""
        } ${address.street2.trim()}`;
      }

      if (street.length > 0) {
        queryParams.street = `${houseNumber}${
          houseNumber.length > 0 ? " " : ""
        }${street}`;
      }

      if (address.postCode && address.postCode.trim() !== "") {
        queryParams.postalcode = address.postCode.trim();
      }

      if (address.city && address.city.trim() !== "") {
        queryParams.city = address.city.trim();
      }

      if (address.state && address.state.trim() !== "") {
        queryParams.state = address.state.trim();
      }

      if (address.country && address.country.trim() !== "") {
        queryParams.country = address.country.trim();
      }
    }

    try {
      await client
        .get(`search`, {
          headers: { "User-Agent": "CultureMap 1.0" },
          params: {
            ...queryParams,
            format: "geojson",
            limit: 10,
          },
        })
        .then((response: AxiosResponse<GeocodingResult>) => {
          if (response.data) {
            result = response.data;

            if (result.features && Array.isArray(result.features))
              result.features = result.features.map((feature) => {
                return {
                  ...feature,
                  properties: {
                    ...feature.properties,
                    title: feature.properties.display_name as string,
                  },
                };
              });
          }
        })
        .catch((err) => {
          logger.error(err);
          throw err;
        });
      return result;
    } catch (err) {
      const failure = err as {
        response?: { status?: unknown };
        error?: unknown;
      };
      if (failure.response) {
        const status = parseInt(String(failure.response.status), 10);

        if (status >= 400) logger.warn(failure.error);
      }

      logger.debug(failure?.error);
    }

    return { features: [], type: "FeatureCollection" };
  }
}
