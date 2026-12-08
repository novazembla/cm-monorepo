import type { Event, EventDate, Prisma } from "../generated/prisma/client.js";
import {
  daoEvent,
  daoEventAssertPlace,
  daoEventExpectDates,
  daoEventGetDatesById,
  daoEventLoadForCopy,
  daoEventCopySlugs,
  daoEventLinkableForCopy,
  daoEventLinkGallery,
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

/** One date of an event as the form sends it. */
type EventDateInput = {
  id?: number | string | null;
  date?: Date | null;
  begin?: Date | null;
  end?: Date | null;
};

/** What a caller sends to create or change an event. */
type EventInput = {
  isImported?: boolean | null;
  hasOwnPlace?: boolean | null;
  dates?: EventDateInput[] | null;
  [key: string]: unknown;
};

/** What a visitor sends to suggest an event or a location. */
export type SuggestionInput = {
  heroImage?: {
    connect?: { id: number; claimKey?: unknown } | null;
    update?: Record<string, unknown> | null;
  } | null;
  directions?: unknown;
  fullAddress?: unknown;
  meta?: {
    website?: unknown;
    instagram?: unknown;
    facebook?: unknown;
  } | null;
  [key: string]: unknown;
};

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
  data: EventInput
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
  data: EventInput
): Promise<Event & { dates: EventDate[] }> => {
  const currentEventDates = await daoEventGetDatesById(ability, id);

  // `null` means "not given", as it does when an event is created
  const { isImported, hasOwnPlace, ...rest } = data;

  const sentDates: EventDateInput[] | undefined = Array.isArray(data.dates)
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
      // a new date is sent with all its values
      dateArgs.create.push({
        date: date.date as Date,
        begin: date.begin as Date,
        end: date.end as Date,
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
      check: async (tx) => {
        await daoEventExpectDates(id, currentEventDates)(tx);
        // the saved row has to keep the rules of the own place, whatever was sent
        await daoEventAssertPlace(tx, data, id);
      },
    }
  );

  // the answer carries the saved dates, so a form can hold their ids
  return { ...event, dates: await daoEventGetDatesById(ability, id) };
};

const ids = (rows: number[]) => rows.map((id) => ({ id }));

/**
 * Copies an event for the caller in one transaction: a draft of the caller's
 * own, never imported, with the texts, the dates, the terms, the venues and
 * the images of the source. The copy goes through the checks of a new event.
 */
export const eventDuplicate = async (
  ability: AppAbility,
  ownerId: number,
  id: number
): Promise<Event> =>
  getPrismaClient().$transaction(async (tx) => {
    const source = await daoEventLoadForCopy(ability, id, tx);
    const slug = await daoEventCopySlugs(tx, source);
    // what the caller could not link by hand is left out of the copy
    const links = await daoEventLinkableForCopy(ability, tx, source);

    const data = {
      title: {
        de: source.title_de ? `${source.title_de} - Duplikat` : "",
        en: source.title_en ? `${source.title_en} - Copy` : "",
      },
      slug,
      description: { de: source.description_de, en: source.description_en },
      metaDesc: { de: source.metaDesc_de, en: source.metaDesc_en },
      status: PublishStatus.DRAFT,
      isImported: false,
      isFree: source.isFree,
      ticketFee: source.ticketFee,
      organiser: source.organiser,
      address: source.address,
      fullAddress: source.fullAddress ?? {},
      directions: source.directions,
      hasOwnPlace: source.hasOwnPlace,
      lat: source.lat,
      lng: source.lng,
      socialMedia: source.socialMedia,
      owner: { connect: { id: ownerId } },
      terms: { connect: ids(links.terms) },
      primaryTerms: { connect: ids(links.primaryTerms) },
      placeTerms: { connect: ids(links.placeTerms) },
      locations: { connect: ids(links.locations) },
      dates: {
        create: source.dates.map(({ date, begin, end }) => ({
          date,
          begin,
          end,
        })),
      },
      ...(links.heroImageId === null
        ? {}
        : { heroImage: { connect: { id: links.heroImageId } } }),
    };

    await daoEventAssertPlace(tx, data);

    const copy = await daoEvent.create(ability, data, { client: tx });

    await daoEventLinkGallery(tx, copy.id, links.galleryIds);

    return copy;
  });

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

export const eventSuggestionCreate = async (
  data: SuggestionInput
): Promise<Event> => {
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
  eventDuplicate,
  eventSuggestionCreate,
};

export default defaults;
