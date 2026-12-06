import httpStatus from "http-status";
import lodash from "lodash";
import { ForbiddenError } from "@casl/ability";
import { accessibleBy } from "@casl/prisma/runtime";
import {
  caslSubject,
  isShareAbility,
  readsPublishedOnly,
} from "@culturemap/core";
import type { AppAbility, AppAction, AppSubjectName } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { ApiError } from "../utils/ApiError.js";
import type { ModelDelegate } from "./model.js";

/** A Prisma `where`, as the rules and the callers build it. */
export type Where = Record<string, unknown>;

/**
 * The Prisma `where` of the rows the caller may `action` on `model`, or `null`
 * when the caller may not do it on any row.
 *
 * The `null` is mandatory: a rule set without a matching rule gives
 * `{ OR: [] }`, and inside an `AND` that returns every row.
 */
export const abilityWhere = (
  ability: AppAbility,
  action: AppAction,
  model: AppSubjectName
): Where | null => {
  if (!ability.can(action, model)) return null;

  try {
    // the typings of `accessibleBy` are per Prisma model; the subject is chosen at runtime
    const accessible = accessibleBy(ability, action) as unknown as {
      ofType(subject: AppSubjectName): Where | undefined;
    };

    return accessible.ofType(model) ?? {};
  } catch (err) {
    if (err instanceof ForbiddenError) return null;
    throw err;
  }
};

/** True for the `where` of a caller who may do it on every row. */
export const isUnrestricted = (where: Where): boolean =>
  Object.keys(where).length === 0;

/** True for the ability of the system itself (cron jobs, scripts): it filters with its own `where`, no client sent it. */
export const isSystemAbility = (ability: AppAbility): boolean =>
  ability.can("manage", "all");

/** Joins `where` parts with AND and leaves out the empty ones. */
export const andWhere = (...parts: Array<Where | undefined | null>): Where => {
  const used = parts.filter(
    (part): part is Where => !!part && !isUnrestricted(part)
  );

  if (used.length === 0) return {};
  if (used.length === 1) return used[0];
  return { AND: used };
};

/** What the read rules of one model do with a client `where`. */
export const readShape = (ability: AppAbility, model: AppSubjectName) => {
  const rules = ability.rulesFor("read", model);
  const conditionsOf = (rule: (typeof rules)[number]) =>
    (rule.conditions ?? {}) as Record<string, unknown>;

  return {
    /**
     * the caller reads the published records only: the rules decide `status`. A link holder is
     * read like a visitor (public filters and public view); the one shared record is let through
     * by its own rule.
     */
    publishedOnly:
      readsPublishedOnly(ability, model) || isShareAbility(ability),
    /** a grant is bound to the owner: the rules decide `owner` */
    ownRecordsOnly: rules.some(
      (rule) => !rule.inverted && "ownerId" in conditionsOf(rule)
    ),
    /** a refusal on `status`: the rules decide `status` */
    statusHidden: rules.some(
      (rule) => rule.inverted && "status" in conditionsOf(rule)
    ),
  };
};

/**
 * A write to a row the caller may not touch: an existing row means refused
 * (what the client sees as "Access Denied"), no row means "Not found".
 */
export const refusedOrMissing = async (
  delegate: Pick<ModelDelegate, "findUnique">,
  id: number
): Promise<never> => {
  const row = await delegate.findUnique({
    where: { id },
    select: { id: true },
  });

  if (row) throw authorizationRejected();
  throw new ApiError(httpStatus.NOT_FOUND, "Not found");
};

/** True when Prisma found no row for a write that carries an ability `where`. */
export const isRecordNotFound = (err: unknown): boolean =>
  (err as { code?: string } | null)?.code === "P2025";

/**
 * Checks a write against the rules: the record rule on the row before the
 * write (on the row after a create, whose defaults carry no owner), then the
 * field rules of every column whose value changes. A refusal throws what the
 * client sees as "Access Denied".
 */
export const assertCan = (
  ability: AppAbility,
  action: Exclude<AppAction, "read">,
  model: AppSubjectName,
  before: Record<string, unknown>,
  after: Record<string, unknown>
): void => {
  const record = (row: Record<string, unknown>) => caslSubject(model, row);

  if (!ability.can(action, record(action === "create" ? after : before)))
    throw authorizationRejected();

  Object.keys(after)
    .filter((field) => !lodash.isEqual(before[field], after[field]))
    .forEach((field) => {
      if (!ability.can(action, record(after), field))
        throw authorizationRejected();
    });
};
