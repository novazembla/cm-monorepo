import type { Event, Prisma } from "../generated/prisma/client.js";
import {
  daoEvent,
  daoEventAssertPlace,
  daoEventExpectDates,
  daoEventGetDatesById,
} from "../dao/index.js";
import {
  daoUserQueryFirst,
  daoImageClaimSuggestionImage,
  parseSuggestionInput,
  parseEventPlaceInput,
} from "../dao/index.js";
import httpStatus from "http-status";
import { ApiError } from "../utils/index.js";
import { plainTextToHtml } from "../utils/htmlHelpers.js";
import { logger } from "./serviceLogging.js";
import { PublishStatus, defineSystemAbility } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";
// import {
//   geocodingGetAddressCandidates,
//   geocodingGetBestMatchingLocation,
// } from "../utils/geocoding";
import { getApiConfig } from "../config/index.js";
import { sendEmail } from "./serviceEmail.js";
import { getSettings } from "./serviceSetting.js";
import { getPrismaClient } from "../db/client.js";

/** an id as the form sends it (a number or its text) against a stored id */
const sameId = (sent: unknown, stored: number) =>
  sent !== null && sent !== undefined && sent !== "" && Number(sent) === stored;

const time = (value: unknown) => new Date(value as string | Date).getTime();

/**
 * Creates an event. `null` means "not given" for the switches the database
 * holds as plain values (then their default applies). The own place is
 * checked first, so nothing is written when it does not hold.
 */
export const eventCreate = async (
  ability: AppAbility,
  data: any
): Promise<Event> => {
  const { isImported, hasOwnPlace, ...rest } = data;
  const input = {
    ...rest,
    ...(isImported === null || isImported === undefined ? {} : { isImported }),
    ...(hasOwnPlace === null || hasOwnPlace === undefined
      ? {}
      : { hasOwnPlace }),
  };

  await daoEventAssertPlace(getPrismaClient(), input);

  return daoEvent.create(ability, input);
};

export const eventUpdate = async (
  ability: AppAbility,
  id: number,
  data: any
): Promise<Event> => {
  const currentEventDates = await daoEventGetDatesById(ability, id);

  // `null` means "not given", as it does when an event is created
  const { isImported, hasOwnPlace, ...rest } = data;

  const sentDates: any[] | undefined = Array.isArray(data.dates)
    ? data.dates
    : undefined;

  const updateArgs: Prisma.EventUpdateInput = {
    dates: {
      update: [],
      create: [],
      deleteMany: [],
    },
  };
  const dateArgs = updateArgs.dates as {
    update: Prisma.EventDateUpdateWithWhereUniqueWithoutEventInput[];
    create: Prisma.EventDateCreateWithoutEventInput[];
    deleteMany: { id: number }[];
  };

  // the stored dates that were not sent back are removed
  for (const date of currentEventDates)
    if (!sentDates?.some((d) => sameId(d.id, date.id)))
      dateArgs.deleteMany.push({ id: date.id });

  for (const date of sentDates ?? []) {
    const stored = currentEventDates.find((d) => sameId(date.id, d.id));

    if (!stored) {
      dateArgs.create.push({
        date: date.date,
        begin: date.begin,
        end: date.end,
      });
      continue;
    }

    // a row that leaves out a value keeps the stored one, so the rule that the
    // end does not lie before the begin sees both values
    const changed = {
      date: date.date ?? stored.date,
      begin: date.begin ?? stored.begin,
      end: date.end ?? stored.end,
    };

    // only a date that changed is written
    if (
      time(stored.date) !== time(changed.date) ||
      time(stored.begin) !== time(changed.begin) ||
      time(stored.end) !== time(changed.end)
    )
      dateArgs.update.push({
        data: changed,
        where: {
          id: stored.id,
        },
      });
  }

  const event: Event = await daoEvent.update(
    ability,
    id,
    {
      ...rest,
      ...(isImported === null || isImported === undefined
        ? {}
        : { isImported }),
      ...(hasOwnPlace === null || hasOwnPlace === undefined
        ? {}
        : { hasOwnPlace }),
      ...updateArgs,
    },
    // the dates above were worked out from the stored ones: another save
    // that changed them in the meantime must not be overwritten silently
    {
      check: async (tx: any) => {
        await daoEventExpectDates(id, currentEventDates)(tx);
        // the saved row has to keep the rules of the own place, whatever was sent
        await daoEventAssertPlace(tx, data, id);
      },
    }
  );

  return event;
};

const sendEmailSuggestionConfirmation = async (id: number | string) => {
  const apiConfig = getApiConfig();
  const settings = await getSettings("settings");

  if (!settings?.contactEmail) return;

  let subject = "";
  let body = "";

  const url = `${apiConfig.baseUrl.backend}/events/update/${id}`;

  if (apiConfig.defaultLanguage === "en") {
    subject = `${apiConfig.email.subjectPrefix} New event suggestion`;
    body = `Dear user,

Someone has posted a new event suggestion. Please review it using the following link: ${url}

Thank you your, 
${apiConfig.appName} team`;
  }

  if (apiConfig.defaultLanguage === "de") {
    subject = `${apiConfig.email.subjectPrefix} Neuer Veranstaltungsvorschlag`;
    body = `Liebe NutzerIn,

Soeben wurde ein neuer Veranstaltungsvorschlag abgesendet. Bitte Prüfen Sie diesen über den folgenden Link: ${url}

Vielen Dank, 
Ihr ${apiConfig.appName} Team`;
  }

  await sendEmail(settings?.contactEmail, subject, body);
};

// t.nonNull.json("title");
//     t.nonNull.json("slug");
//     t.nonNull.json("description");
//     t.nonNull.string("address");
//     t.nonNull.string("organiser");
//     t.nonNull.boolean("isFree");
//     t.json("meta");
//     t.json("terms");
//     t.json("heroImage");

export const eventSuggestionCreate = async (data: any): Promise<Event> => {
  const eventOwner = await daoUserQueryFirst(defineSystemAbility(), {
    ownsSubmittedSuggestions: true,
  });

  if (!eventOwner) {
    logger.error("eventSuggestionCreate suggestion owner not found");
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Suggestion could not be stored in the database"
    );
  }

  // nothing is written before the relation inputs and the image are known to be fine
  parseSuggestionInput("Event", data);
  parseEventPlaceInput(data, "suggestion");

  // the suggester is not logged in: the service sets owner and status itself.
  // Taking the image over is part of the suggestion: both are stored together,
  // or neither.
  const event = await getPrismaClient().$transaction(async (tx) => {
    if (data?.heroImage?.connect?.id)
      await daoImageClaimSuggestionImage(
        tx,
        data.heroImage.connect,
        data.heroImage.update
      );

    return daoEvent.create(
      defineSystemAbility(),
      {
        ...data,
        // directions are stored as HTML: the plain text of the visitor is escaped first; blank text is no directions
        ...(typeof data?.directions === "string"
          ? {
              directions:
                data.directions.trim() === ""
                  ? null
                  : plainTextToHtml(data.directions),
            }
          : {}),
        socialMedia: {
          website: data?.meta?.website,
          instagram: data?.meta?.instagram,
          facebook: data?.meta?.facebook,
        },
        isImported: false,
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
            id: eventOwner.id,
          },
        },
      },
      { client: tx }
    );
  });

  if (event?.id) {
    await sendEmailSuggestionConfirmation(event.id);
  }
  return event;
};

const defaults = {
  eventCreate,
  eventUpdate,
  eventSuggestionCreate,
};

export default defaults;
