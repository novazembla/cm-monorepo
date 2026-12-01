import type { AppAbility } from "@culturemap/core";
import { getPrismaClient } from "../db/client.js";

/** The owner columns a client may read: the name, never the contact data or the role. */
export const ownerSelect = {
  id: true,
  firstName: true,
  lastName: true,
} as const;

/**
 * The include of `owner` for one query: only when the query selects it and the
 * caller may update records of the model at all. Anyone else gets `null` from
 * the field, so the owner is not loaded for them. The row the caller may read
 * it on is decided where the field resolves.
 */
export const ownerInclude = (
  ability: AppAbility,
  model: "Event" | "Location" | "Tour" | "Page",
  fields: Set<string>
) =>
  fields.has("owner") && ability.can("update", model)
    ? { owner: { select: ownerSelect } }
    : {};

/** The owner columns of a user, as the field answers them. */
export interface OwnerName {
  id: number;
  firstName: string;
  lastName: string;
}

/** The id of the owner of one record, and the owner's name. */
export interface StoredOwner {
  ownerId: number;
  owner: OwnerName | null;
}

/**
 * The owner of one stored record, for the rows that carry neither the owner nor
 * its id (nested relations, mutation answers). `null` when the record is gone.
 */
export const daoOwnerOfRecord = async (
  model: "Event" | "Location" | "Tour" | "Page",
  id: number
): Promise<StoredOwner | null> => {
  const client = getPrismaClient();
  const args = {
    where: { id },
    select: { ownerId: true, owner: { select: ownerSelect } },
  };

  switch (model) {
    case "Event":
      return client.event.findUnique(args);
    case "Location":
      return client.location.findUnique(args);
    case "Tour":
      return client.tour.findUnique(args);
    default:
      return client.page.findUnique(args);
  }
};
