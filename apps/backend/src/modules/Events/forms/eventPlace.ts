import { escapeHtml, isEmptyHtml } from "~/utils/htmlHelpers";
import type { PlaceTaxonomy } from "~/components/forms/placeTaxonomies";

/** The six keys of an event's full address, in the order the address fields show them. */
export const FULL_ADDRESS_KEYS = [
  "street1",
  "houseNumber",
  "street2",
  "co",
  "postCode",
  "city",
] as const;

/** Form key of the checkbox of a place term. */
export const placeTermKey = (id: number | string) => `placeterm_${id}`;

const PLACE_TERM_PREFIX = "placeterm_";

/**
 * Stored directions as the editor takes them. Directions are HTML; an old value is plain text without
 * the tags the editor writes, which would lose its line breaks when read as HTML, so it becomes paragraphs (blank line) and
 * line breaks, text escaped.
 */
export const directionsToEditorHtml = (stored: unknown): string => {
  if (typeof stored !== "string" || stored === "") return "";
  if (/<\/?(?:p|br|strong|em|b|i|a)\b[^>]*>/i.test(stored)) return stored;

  return stored
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n(?:[ \t]*\n)+/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
};

const asText = (value: unknown) =>
  typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : "";

const asPoint = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** The place fields of a stored event, as the update query returns them. */
type EventPlaceSource = {
  hasOwnPlace?: boolean | null;
  lat?: number | null;
  lng?: number | null;
  directions?: string | null;
  fullAddress?: unknown;
  placeTerms?: ({ id?: number } | null)[] | null;
};

/**
 * The form values of an event's own place: the full address (one key per field, empty text for a missing
 * one), the switch, the point (`null` when there is none, as the API sends it and the map picker writes it), the directions (HTML) and one checkbox per place term. A stored
 * term the form does not offer (its taxonomy is not mapped any more, or it is the fixed term of event
 * locations) is checked too, so a save sends it back and keeps it.
 */
export const eventPlaceToFormValues = (
  event: EventPlaceSource | null | undefined,
  placeTaxonomies: PlaceTaxonomy[]
): Record<string, unknown> => {
  const fullAddress =
    event?.fullAddress && typeof event.fullAddress === "object"
      ? (event.fullAddress as Record<string, unknown>)
      : {};

  const values: Record<string, unknown> = {
    hasOwnPlace: !!event?.hasOwnPlace,
    lat: event?.lat ?? null,
    lng: event?.lng ?? null,
    directions: event?.directions ?? "",
  };

  for (const key of FULL_ADDRESS_KEYS) values[key] = asText(fullAddress[key]);

  const stored = new Set<number>(
    (Array.isArray(event?.placeTerms) ? event.placeTerms : [])
      .map((term) => term?.id)
      .filter((id): id is number => typeof id === "number")
  );
  const shown = new Set<number>();

  for (const taxonomy of placeTaxonomies)
    for (const term of taxonomy.terms) {
      shown.add(term.id);
      values[placeTermKey(term.id)] = stored.has(term.id);
    }

  for (const id of stored) if (!shown.has(id)) values[placeTermKey(id)] = true;

  return values;
};

/**
 * The place part of an event save. The full address holds only the fields with text (the stored JSON is
 * replaced as a whole, so a cleared field disappears; no text at all is the empty address). A city alone
 * is not an address either (the create form pre-fills it with the default city), so it is sent as the
 * empty address; with any other field filled, the city goes along. Directions are
 * `null` when empty, the point `null` when it is no number. Update sends the checked place terms as `set`;
 * create connects them, and only when there are any.
 */
export const eventPlaceFromFormValues = (
  values: Record<string, unknown>,
  mode: "create" | "update"
): Record<string, unknown> => {
  const fullAddress: Record<string, string> = {};
  for (const key of FULL_ADDRESS_KEYS) {
    const text = values[key];
    if (typeof text === "string" && text.trim() !== "") fullAddress[key] = text;
  }
  if (Object.keys(fullAddress).join() === "city") delete fullAddress.city;

  const directions =
    typeof values.directions === "string" && !isEmptyHtml(values.directions)
      ? values.directions
      : null;

  const terms = Object.keys(values)
    .filter((key) => key.startsWith(PLACE_TERM_PREFIX) && values[key] === true)
    .map((key) => ({ id: Number(key.slice(PLACE_TERM_PREFIX.length)) }))
    .filter((term) => Number.isInteger(term.id));

  return {
    fullAddress,
    directions,
    hasOwnPlace: !!values.hasOwnPlace,
    lat: asPoint(values.lat),
    lng: asPoint(values.lng),
    ...(mode === "update"
      ? { placeTerms: { set: terms } }
      : terms.length > 0
        ? { placeTerms: { connect: terms } }
        : {}),
  };
};
