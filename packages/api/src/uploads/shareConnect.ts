import type { ShareGrant } from "@culturemap/core";

/** The relation keys an upload of a link holder may name: the hero image of the record, and the gallery of a location. */
const SHARE_CONNECT_KEYS: Record<ShareGrant["subject"], readonly string[]> = {
  Location: ["heroImageLocations", "locations"],
  Event: ["heroImageEvents"],
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** The ids a `{ connect: ref | [ref] }` names, or null when the value has another shape. */
const connectedIds = (value: unknown): number[] | null => {
  if (!isPlainObject(value)) return null;

  const refs = Array.isArray(value.connect) ? value.connect : [value.connect];
  const ids: number[] = [];
  for (const ref of refs) {
    if (!isPlainObject(ref) || typeof ref.id !== "number") return null;
    ids.push(ref.id);
  }

  return ids;
};

/**
 * True when an upload's `connectWith` names the shared record and nothing else: at least one key,
 * every key one of the record's own, and every connected id the record's id. An upload that
 * connects to nothing is refused, so a link holder never leaves an image that belongs to no record.
 */
export const isSharedConnectWith = (
  share: ShareGrant,
  connectWith: Record<string, unknown>
): boolean => {
  const entries = Object.entries(connectWith);
  if (entries.length === 0) return false;

  const keys = SHARE_CONNECT_KEYS[share.subject];

  return entries.every(([key, value]) => {
    if (!keys.includes(key)) return false;

    const ids = connectedIds(value);
    return (
      ids !== null && ids.length > 0 && ids.every((id) => id === share.recordId)
    );
  });
};
