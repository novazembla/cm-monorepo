/**
 * bug-ids – the shape of bug and security IDs, shared by check-bugs, security-view, bug-scopes and
 * new-bug-id (one module, no imports from the other scripts).
 *
 * New IDs are random: `KB-` or `SEC-` plus 6 characters from ID_ALPHABET (no 0, 1, O, I, L, which
 * look alike), with at least one letter so a new ID never looks like a legacy number. Legacy IDs
 * stay valid: `KB-<digits>`, `SEC-<digits>`, `EV|IO|BD|CSV|XLS|UI-<digits>`, `S|D|F|A<digits>`.
 */

export const ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const ID_CODE_LENGTH = 6;

/** A random code: 6 alphabet characters, at least one of them a letter (lookahead). */
const CODE_SRC = "(?=[2-9A-HJKMNP-Z]{0,5}[A-HJKMNP-Z])[2-9A-HJKMNP-Z]{6}";

/** Source of a KB ID (random code, tried first, or legacy digits); the caller adds its own terminator rule. */
export const KB_ID_SRC = String.raw`KB-(?:${CODE_SRC}|\d+)`;

/** Source of a SEC ID; it must not run on into a word character or a dash (`SEC-12AB`, `SEC-4M9QRA-2` are no IDs). */
export const SEC_ID_SRC = String.raw`SEC-(?:${CODE_SRC}|\d+)(?![\w-])`;

/** Source of any bug ID in a heading or a [BUG] title (before the terminator rule). */
export const BUG_ID_SRC = String.raw`(?:(?:EV|IO|BD|CSV|XLS|UI)-\d+|${KB_ID_SRC}|[SDFA]\d+)`;

/** True for an ID in the new random form (`KB-` / `SEC-` + a code with a letter). */
export const isNewId = (id) =>
  new RegExp(`^(?:KB|SEC)-${CODE_SRC}$`).test(String(id));

/**
 * Order of SEC IDs: legacy numbers first in numeric order, then random ones alphabetically.
 * Legacy numeric order is what the generated security list has always used.
 */
export function compareSecIds(a, b) {
  const na = /^SEC-(\d+)$/.exec(a);
  const nb = /^SEC-(\d+)$/.exec(b);
  if (na && nb) return Number(na[1]) - Number(nb[1]);
  if (na) return -1;
  if (nb) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}
