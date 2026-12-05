import { invalidInput, allowlist, parseOrReject } from "./allowlist.js";
import type { TaxMapping } from "@culturemap/core";
import type { ApiDbClient } from "../db/client.js";
import { settingId, settingJson } from "../utils/settings.js";

/**
 * The own place of an event: the values it has after a write, and the rules
 * that have to hold for them. One check serves create and update, so every
 * stored event keeps the rules.
 */

/** the place values of an event after a write: the input over the stored row */
export interface EventPlace {
  hasOwnPlace: boolean;
  lat: number | null;
  lng: number | null;
  fullAddress: unknown;
}

/** the keys of the full address an own place cannot do without */
const REQUIRED_ADDRESS_KEYS = [
  "street1",
  "houseNumber",
  "postCode",
  "city",
] as const;

/** the taxonomies of `taxMapping` whose terms describe a place */
const PLACE_TAXONOMY_KEYS = [
  "typeOfInstitution",
  "typeOfOrganisation",
  "targetAudience",
] as const;

const isFilled = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0;

const isCoordinate = (value: number, limit: number) =>
  Number.isFinite(value) && Math.abs(value) <= limit;

/**
 * The first input field the place breaks, or null. The point has to be a
 * coordinate whatever the switch says; an own place that is switched on needs
 * the address and the point. A switched-off place needs nothing.
 */
export const eventPlaceProblem = (
  place: EventPlace
): "fullAddress" | "lat" | "lng" | null => {
  const address =
    place.fullAddress !== null &&
    typeof place.fullAddress === "object" &&
    !Array.isArray(place.fullAddress)
      ? (place.fullAddress as Record<string, unknown>)
      : {};

  if (place.hasOwnPlace) {
    if (!REQUIRED_ADDRESS_KEYS.every((key) => isFilled(address[key])))
      return "fullAddress";
  }

  if (place.lat !== null && !isCoordinate(place.lat, 90)) return "lat";
  if (place.lng !== null && !isCoordinate(place.lng, 180)) return "lng";

  if (place.hasOwnPlace) {
    if (place.lat === null) return "lat";
    if (place.lng === null) return "lng";
  }

  return null;
};

/** the ids a place-term input adds to an event: `connect` and `set`, not `disconnect` */
const addedTermIds = (input: unknown): number[] => {
  const ids: number[] = [];

  for (const key of ["connect", "set"]) {
    const value = (input as Record<string, unknown> | null | undefined)?.[key];
    for (const item of (Array.isArray(value)
      ? value
      : value
        ? [value]
        : []) as ({ id?: unknown } | null | undefined)[])
      if (typeof item?.id === "number") ids.push(item.id);
  }

  return [...new Set(ids)];
};

/**
 * Refuses the place terms a request adds when they do not belong to a
 * taxonomy mapped for places. Terms that are stored already are not looked at
 * again, so a later change of the mapping never blocks another save.
 */
const assertPlaceTerms = async (
  db: ApiDbClient,
  input: unknown,
  id?: number
) => {
  if (input === undefined || input === null) return;

  parseOrReject(
    allowlist.Event.relations.placeTerms.schema,
    input,
    "placeTerms"
  );

  let ids = addedTermIds(input);

  if (id !== undefined && ids.length > 0) {
    const linked = await db.event.findUnique({
      where: { id },
      select: { placeTerms: { select: { id: true } } },
    });
    const stored = new Set<number>(
      (linked?.placeTerms ?? []).map((term: { id: number }) => term.id)
    );
    ids = ids.filter((termId) => !stored.has(termId));
  }

  if (ids.length === 0) return;

  const setting = await db.setting.findFirst({
    where: { scope: "settings", key: "taxMapping" },
  });
  const mapping = settingJson<TaxMapping>(setting);
  const mapped = new Set<number>();

  for (const key of PLACE_TAXONOMY_KEYS) {
    const taxonomyId = settingId(mapping?.[key]);
    if (taxonomyId !== null) mapped.add(taxonomyId);
  }

  const terms: { id: number; taxonomyId: number }[] = await db.term.findMany({
    where: { id: { in: ids } },
    select: { id: true, taxonomyId: true },
  });

  if (
    terms.length !== ids.length ||
    terms.some((term) => !mapped.has(term.taxonomyId))
  )
    throw invalidInput("placeTerms");
};

/**
 * Refuses a write whose place terms or merged place are not allowed. `id` is
 * the stored event of an update: what the input leaves out comes from the row.
 * A create starts from the defaults of an event without an own place.
 */
export const daoEventAssertPlace = async (
  db: ApiDbClient,
  input: Record<string, unknown>,
  id?: number
): Promise<void> => {
  await assertPlaceTerms(db, input.placeTerms, id);

  const stored: EventPlace | null =
    id === undefined
      ? { hasOwnPlace: false, lat: null, lng: null, fullAddress: {} }
      : await db.event.findUnique({
          where: { id },
          select: {
            hasOwnPlace: true,
            lat: true,
            lng: true,
            fullAddress: true,
          },
        });

  // a row that is not there is for the data layer to refuse
  if (!stored) return;

  const pick = <K extends keyof EventPlace>(key: K): EventPlace[K] =>
    input[key] === undefined ? stored[key] : (input[key] as EventPlace[K]);

  const problem = eventPlaceProblem({
    // a `null` switch means "not given"
    hasOwnPlace: (input.hasOwnPlace as boolean | null) ?? stored.hasOwnPlace,
    lat: pick("lat"),
    lng: pick("lng"),
    fullAddress: pick("fullAddress"),
  });

  if (problem) throw invalidInput(problem);
};
