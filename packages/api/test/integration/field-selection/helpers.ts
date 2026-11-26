/**
 * Shared setup of the field-selection pins: the data sets the cases read and a few small helpers.
 * The cases read as an editor, who sees every record, so that what a case shows is the selection
 * of fields and not the visibility rules.
 */
import { getFactories, testDb } from "../../support/db";

export const sortedIds = (
  items: { id: number }[] | null | undefined
): number[] => (items ?? []).map((i) => i.id).sort((a, b) => a - b);

/** A tour with a hero image and `count` stops (numbers 1..count) at one location. */
export async function tourWithStops(count = 2) {
  const f = getFactories();
  const location = await f.location();
  const tour = await f.tour({ heroImage: true });
  const stops: number[] = [];
  for (let n = 1; n <= count; n += 1)
    stops.push(
      (
        await f.tourStop({
          tourId: tour.id,
          locationId: location.id,
          ownerFromTour: true,
          number: n,
        })
      ).id
    );
  return {
    tour,
    location,
    stops,
    heroImageId: tour.heroImage?.id as number,
  };
}

/** Two terms of one taxonomy that a location or an event can carry. */
export async function twoTerms() {
  const tax = await getFactories().taxonomy({
    name: "Zielgruppe",
    nameEn: "Audience",
    modules: ["event", "location"],
    collectPrimaryTerm: true,
    terms: ["Kinder", "Senioren"],
  });
  return { taxonomy: tax, ids: tax.terms.map((t) => t.id) };
}

/** The hero image id of a stored event (the event factory does not hand it out). */
export async function eventHeroImageId(eventId: number): Promise<number> {
  const row = await testDb().event.findUniqueOrThrow({
    where: { id: eventId },
    select: { heroImageId: true },
  });
  return row.heroImageId as number;
}

/**
 * One published record per list that has a hero image, with the id of that image.
 * `root` is the query field, `list` the field of the result type, `result` and `item` the type names.
 */
export const LIST_KINDS = [
  {
    name: "tours",
    root: "tours",
    list: "tours",
    result: "TourQueryResult",
    item: "Tour",
    seed: async () => {
      const tour = await getFactories().tour({ heroImage: true });
      return { id: tour.id, heroImageId: tour.heroImage?.id as number };
    },
  },
  {
    name: "events",
    root: "events",
    list: "events",
    result: "EventQueryResult",
    item: "Event",
    seed: async () => {
      const event = await getFactories().event({ heroImage: true });
      return { id: event.id, heroImageId: await eventHeroImageId(event.id) };
    },
  },
  {
    name: "locations",
    root: "locations",
    list: "locations",
    result: "LocationQueryResult",
    item: "Location",
    seed: async () => {
      const location = await getFactories().location({ heroImage: true });
      return { id: location.id, heroImageId: location.heroImage?.id as number };
    },
  },
  {
    name: "pages",
    root: "pages",
    list: "pages",
    result: "PageQueryResult",
    item: "Page",
    seed: async () => {
      const page = await getFactories().page({ heroImage: true });
      return { id: page.id, heroImageId: page.heroImage?.id as number };
    },
  },
] as const;
