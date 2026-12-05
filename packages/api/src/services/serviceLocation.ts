import type { Location } from "../generated/prisma/client.js";
import {
  daoUserQueryFirst,
  daoLocation,
  daoImageClaimSuggestionImage,
  parseSuggestionInput,
} from "../dao/index.js";
import httpStatus from "http-status";
import { ApiError } from "../utils/index.js";
import { logger } from "./serviceLogging.js";
import { PublishStatus, defineSystemAbility } from "@culturemap/core";
import {
  geocodingGetAddressCandidates,
  geocodingGetBestMatchingLocation,
} from "../utils/geocoding/index.js";
import type { Address } from "../types/index.js";
import { getApiConfig } from "../config/index.js";
import { getPrismaClient } from "../db/client.js";
import type { SuggestionInput } from "./serviceEvent.js";
import { sendEmail } from "./serviceEmail.js";
import { getSettings } from "./serviceSetting.js";

const sendEmailSuggestionConfirmation = async (id: number | string) => {
  const apiConfig = getApiConfig();
  const settings = await getSettings("settings");

  if (!settings?.contactEmail) return;

  let subject = "";
  let body = "";

  const url = `${apiConfig.baseUrl.backend}/locations/update/${id}`;

  if (apiConfig.defaultLanguage === "en") {
    subject = `${apiConfig.email.subjectPrefix} New map location suggestion`;
    body = `Dear user,

Someone has posted a new location suggestion. Please review it using the following link: ${url}

Thank you your, 
${apiConfig.appName} team`;
  }

  if (apiConfig.defaultLanguage === "de") {
    subject = `${apiConfig.email.subjectPrefix} Neuer Kartenpunktvorschlag`;
    body = `Liebe NutzerIn,

Soeben wurde ein neuer Kartenpunktvorschlag abgesendet. Bitte Prüfen Sie diesen über den folgenden Link: ${url}

Vielen Dank, 
Ihr ${apiConfig.appName} Team`;
  }

  await sendEmail(settings?.contactEmail, subject, body);
};

export const locationSuggestionCreate = async (
  data: SuggestionInput & { address?: Address }
): Promise<Location> => {
  const locationOwner = await daoUserQueryFirst(defineSystemAbility(), {
    ownsSubmittedSuggestions: true,
  });

  if (!locationOwner) {
    logger.error("locationSuggestionCreate suggestion owner not found");
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Suggestion could not be stored in the database"
    );
  }

  // the relation inputs are checked first; the image is claimed in the transaction below, together with the location
  parseSuggestionInput("Location", data);

  const geoCodeCandidates = await geocodingGetAddressCandidates(
    // without an address the geocoders answer no candidates
    data.address as Address
  );
  const point = geocodingGetBestMatchingLocation(
    geoCodeCandidates,
    data?.address?.postCode ?? ""
  );
  data = {
    ...data,
    lat: point.lat,
    lng: point.lng,
    geoCodingInfo: geoCodeCandidates,
  };

  // an anonymous visitor has no right to create a location: the service sets
  // the owner and the status itself. Taking the image over is part of the
  // suggestion: both are stored together, or neither.
  const location = await getPrismaClient().$transaction(async (tx) => {
    if (data?.heroImage?.connect?.id)
      await daoImageClaimSuggestionImage(
        tx,
        data.heroImage.connect,
        data.heroImage.update
      );

    return daoLocation.create(
      defineSystemAbility(),
      {
        ...data,
        heroImage: data?.heroImage?.connect?.id
          ? {
              connect: {
                id: data?.heroImage?.connect?.id,
              },
            }
          : undefined,
        status: PublishStatus.SUGGESTION,
        owner: {
          connect: {
            id: locationOwner.id,
          },
        },
      },
      { client: tx }
    );
  });

  if (location?.id) {
    await sendEmailSuggestionConfirmation(location.id);
  }
  return location;
};
const defaults = {
  locationSuggestionCreate,
};

export default defaults;
