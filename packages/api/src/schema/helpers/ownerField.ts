import { caslSubject } from "@culturemap/core";
import type { AppSubjectName } from "@culturemap/core";
import { daoOwnerOfRecord } from "../../dao/owner.js";
import type { OwnerName } from "../../dao/owner.js";
import type { ResolverContext } from "../context.js";
import { builder } from "../builder.js";

/** The name of the user who owns a record. */
export type OwnerShape = OwnerName;

export const Owner = builder.objectRef<OwnerShape>("Owner").implement({
  description:
    "The user who owns a record: the name only, for callers who may update the record.",
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    firstName: t.exposeString("firstName", { nullable: false }),
    lastName: t.exposeString("lastName", { nullable: false }),
  }),
});

type OwnedModel = Extract<
  AppSubjectName,
  "Event" | "Location" | "Tour" | "Page"
>;

interface OwnedRecord {
  id: number;
  ownerId?: number | null;
  owner?: OwnerShape | null;
}

/**
 * The owner of a record, for the callers who may update that record: every
 * record for the callers who may update all of them, the own records for the
 * others, nothing for anyone else (a visitor, the role `user`, a preview token).
 * The rule is decided here, per record, so it holds on every path that answers
 * the type: lists, single reads, nested relations and mutation answers.
 */
export const resolveOwner = async (
  model: OwnedModel,
  record: OwnedRecord,
  ctx: ResolverContext
): Promise<OwnerShape | null> => {
  if (!ctx.tokenInfo.validAccessTokenProvided || !ctx.apiUser) return null;

  // a caller who may update none of them is done without a look at the row
  if (!ctx.ability.can("update", model)) return null;

  let { ownerId, owner } = record;

  // a nested relation or a mutation answer carries neither the owner nor its id
  if (typeof ownerId !== "number" || owner === undefined) {
    const stored = await daoOwnerOfRecord(model, record.id);

    if (!stored) return null;
    ownerId = stored.ownerId;
    owner = stored.owner;
  }

  if (!ctx.ability.can("update", caslSubject(model, { ownerId }))) return null;
  if (!owner) return null;

  return {
    id: owner.id,
    firstName: owner.firstName,
    lastName: owner.lastName,
  };
};
