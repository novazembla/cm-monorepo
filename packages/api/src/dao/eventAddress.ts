import { z } from "zod";

import { htmlTextLength } from "../utils/htmlHelpers.js";
import { parseOrReject } from "./allowlist.js";

/**
 * The full address and the directions of an event, as a client may send them.
 * The address has the keys of a location's address, all of them text, and a
 * key that is not listed is rejected, never dropped.
 */

/** the most a client may send as directions */
export const DIRECTIONS_MAX_LENGTH = 2000;

const text = z.string();

/** a key a suggestion must fill in: text with something in it besides spaces */
const filled = text.trim().min(1);

const fullAddressShape = {
  co: text,
  street1: text,
  street2: text,
  houseNumber: text,
  postCode: text,
  city: text,
};

const upsertAddress = z.strictObject(fullAddressShape).partial();

const suggestionAddress = z.strictObject({
  co: text.optional(),
  street1: filled,
  street2: text.optional(),
  houseNumber: filled,
  postCode: filled,
  city: filled,
});

/** the plain text of a suggestion: every character counts */
const suggestionDirections = z.string().max(DIRECTIONS_MAX_LENGTH);

/** the HTML of an editor: only the visible text counts, not the tags */
const upsertDirections = z
  .string()
  .refine(
    (html) => (htmlTextLength(html) ?? html.length) <= DIRECTIONS_MAX_LENGTH,
    {
      message: `Too big: expected string to have <=${DIRECTIONS_MAX_LENGTH} visible characters`,
    }
  );

/**
 * Checks the full address and the directions of an event write. A suggestion
 * has to carry the address; a write of an editor may leave any key out. A
 * `null` is not checked here: the write turns a null address into the empty
 * address and a null directions into no directions, and a field left out
 * keeps its stored value.
 */
export const parseEventPlaceInput = (
  data: { fullAddress?: unknown; directions?: unknown },
  kind: "suggestion" | "upsert"
): void => {
  const { fullAddress, directions: sentDirections } = data;

  if (
    kind === "suggestion" ||
    (fullAddress !== undefined && fullAddress !== null)
  )
    parseOrReject(
      kind === "suggestion" ? suggestionAddress : upsertAddress,
      fullAddress,
      "fullAddress"
    );

  if (sentDirections !== undefined && sentDirections !== null)
    parseOrReject(
      kind === "suggestion" ? suggestionDirections : upsertDirections,
      sentDirections,
      "directions"
    );
};
