import axios, { type AxiosResponse } from "axios";
import axiosRetry from "axios-retry";
import { cappedExponentialDelay, retryAfterDelay } from "../retryDelay.js";

import type { ApiPrismaClient } from "../../db/client.js";
import pkg from "lodash";

import type { GeoLocation, Address } from "../../types/index.js";
import type { GeocodingResult } from "./import.js";
import { geocodingGetCenterOfGravity } from "./index.js";
import logger from "../../services/serviceLogging.js";
import { getApiConfig } from "../../config/index.js";
const { pick } = pkg;

axiosRetry(axios, { retries: 3, retryDelay: cappedExponentialDelay });

// https://photon.komoot.io/

export class GeoCoderKomoot {
  async query(
    address: Address,
    prisma?: ApiPrismaClient,
    point?: GeoLocation
  ): Promise<GeocodingResult> {
    const centerOfGravity =
      point ?? (await geocodingGetCenterOfGravity(prisma));

    const client = axios.create({
      baseURL: getApiConfig().geoCodingBaseUrls.komoot,
    });
    axiosRetry(client, { retries: 3, retryDelay: retryAfterDelay });

    let result: GeocodingResult = { features: [], type: "FeatureCollection" };

    if (!address) return result;

    const query = [];

    if (address.city && address.city.trim() !== "")
      query.push(encodeURIComponent(address.city.trim()));

    if (address.street1 && address.street1.trim() !== "")
      query.push(encodeURIComponent(address.street1.trim()));

    if (address.street2 && address.street2.trim() !== "")
      query.push(encodeURIComponent(address.street2.trim()));

    if (address.postCode && address.postCode.trim() !== "")
      query.push(encodeURIComponent(address.postCode.trim()));

    if (address.country && address.country.trim() !== "")
      query.push(encodeURIComponent(address.country.trim()));

    let latLon = "";
    if (centerOfGravity)
      latLon = `&lat=${centerOfGravity.lat}&lon=${centerOfGravity.lng}`;

    try {
      await client
        .get(`?q=${query.join(", ")}${latLon}`, {
          headers: { "User-Agent": "CultureMap 1.0" },
        })
        .then((response: AxiosResponse<GeocodingResult>) => {
          if (response.data) {
            result = response.data;

            if (result.features && Array.isArray(result.features))
              result.features = result.features.map((feature) => {
                const titleAttr = pick(feature.properties, [
                  "name",
                  "street",
                  "housenumber",
                  "postcode",
                  "city",
                  "country",
                ]) as Record<string, string>;

                const title = Object.keys(titleAttr)
                  .map((key) => titleAttr[key])
                  .join(", ");
                return {
                  ...feature,
                  properties: {
                    ...feature.properties,
                    title,
                  },
                };
              });
          }
        })
        .catch((err) => {
          throw err;
        });
    } catch (err) {
      const failure = err as { response?: { status?: unknown } };
      if (failure.response) {
        const status = parseInt(String(failure.response.status), 10);

        if (status >= 400) logger.error(err);
      }

      logger.debug(err);
    }

    return result;
  }
}
