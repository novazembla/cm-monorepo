import { AbilityBuilder, subject } from "@casl/ability";
import type { Ability } from "@casl/ability";
import { createPrismaAbility } from "@casl/prisma/runtime";

import { PublishStatus } from "../utils/enums";
import type { PermissionNames } from "../roles";

export type AppAction = "create" | "read" | "update" | "delete";

/** The Prisma models the rules are written for (the other models follow with their data layer). */
export type AppSubjectName = "Event" | "Location" | "Tour" | "Page";

export type AppAbility = Ability<
  [AppAction | "manage", AppSubjectName | "all" | Record<string, unknown>],
  Record<string, unknown>
>;

/** What the rules need to know about the caller: fits the authenticated API and app users. */
export interface AbilityUser {
  id: number;
  permissions: PermissionNames[];
}

interface ContentSubject {
  subject: AppSubjectName;
  prefix: "event" | "location" | "tour" | "page";
  /** the boolean column that only editors may set */
  importedField?: "isImported";
}

export const CONTENT_SUBJECTS: ReadonlyArray<ContentSubject> = [
  { subject: "Event", prefix: "event", importedField: "isImported" },
  { subject: "Location", prefix: "location" },
  { subject: "Tour", prefix: "tour" },
  { subject: "Page", prefix: "page" },
];

/** The stati a caller without the right to update everything may set on a record. */
export const CONTRIBUTOR_STATUSES: PublishStatus[] = [
  PublishStatus.DRAFT,
  PublishStatus.FORREVIEW,
  PublishStatus.TRASHED,
];

/** Every other status: set by an editor, an import or the system. */
export const RESTRICTED_STATUSES: PublishStatus[] = (
  Object.values(PublishStatus).filter(
    (value) => typeof value === "number"
  ) as PublishStatus[]
).filter((status) => !CONTRIBUTOR_STATUSES.includes(status));

/**
 * Permissions that are not turned into rules yet (their models follow with
 * their data layer). Together with the permissions the content rules consume
 * this lists every permission name.
 */
export const NOT_YET_MAPPED: PermissionNames[] = [
  "userCreate",
  "userRead",
  "userUpdate",
  "userDelete",
  "settingRead",
  "settingUpdate",
  "taxRead",
  "taxCreate",
  "taxUpdate",
  "taxDelete",
  "imageRead",
  "imageCreateOwn",
  "imageUpdateOwn",
  "imageDeleteOwn",
  "imageDelete",
  "profileRead",
  "profileUpdate",
  "accessAsAuthenticatedUser",
  "canPreview",
  "canRefreshAccessToken",
  "canConfirmToken",
];

/** The permission names the content rules read for one subject, plus `canAccessTrash`. */
export const contentPermissionsOf = (prefix: string): PermissionNames[] =>
  [
    "Create",
    "Read",
    "ReadOwn",
    "Update",
    "UpdateOwn",
    "Delete",
    "DeleteOwn",
  ].map((suffix) => `${prefix}${suffix}` as PermissionNames);

const detectSubjectType = (object: Record<string, unknown>) =>
  object.__caslSubjectType__ as AppSubjectName;

const newBuilder = () => new AbilityBuilder<AppAbility>(createPrismaAbility);

/**
 * The rules of one caller (null: not logged in or no accepted access token).
 *
 * The rules are generated from the permission names of the caller, not from
 * the role: the permissions of the access token decide (a preview token
 * carries only the read permissions).
 */
export const defineAbilityFor = (user: AbilityUser | null): AppAbility => {
  const { can, cannot, build } = newBuilder();
  const permissions = user?.permissions ?? [];
  const has = (permission: PermissionNames) => permissions.includes(permission);
  const id = user?.id;

  CONTENT_SUBJECTS.forEach(({ subject: model, prefix, importedField }) => {
    const p = (suffix: string) => `${prefix}${suffix}` as PermissionNames;

    // read
    if (has(p("Read"))) can("read", model);
    else if (has(p("ReadOwn")) && id !== undefined)
      can("read", model, { ownerId: id });
    else can("read", model, { status: PublishStatus.PUBLISHED });

    if (
      (has(p("Read")) || (has(p("ReadOwn")) && id !== undefined)) &&
      !has("canAccessTrash")
    )
      cannot("read", model, {
        status: { in: [PublishStatus.TRASHED, PublishStatus.DELETED] },
      });

    // create
    if (has(p("Create")) && has(p("Update"))) can("create", model);
    else if (has(p("Create")) && id !== undefined) {
      can("create", model, { ownerId: id });
      cannot("create", model, ["status"], {
        status: { in: RESTRICTED_STATUSES },
      });
      if (importedField) cannot("create", model, [importedField]);
    }

    // update
    if (has(p("Update"))) can("update", model);
    else if (has(p("UpdateOwn")) && id !== undefined) {
      can("update", model, { ownerId: id });
      cannot("update", model, ["ownerId"]);
      cannot("update", model, ["status"], {
        status: { in: RESTRICTED_STATUSES },
      });
      if (importedField) cannot("update", model, [importedField]);
    }

    // delete
    if (has(p("Delete"))) can("delete", model);
    else if (has(p("DeleteOwn")) && id !== undefined)
      can("delete", model, { ownerId: id });
  });

  return build({ detectSubjectType });
};

/** Cron jobs, scripts and effects of the system itself: allowed to do everything. */
export const defineSystemAbility = (): AppAbility => {
  const { can, build } = newBuilder();
  can("manage", "all");
  return build({ detectSubjectType });
};

/** Tags a plain record with its model so `ability.can` can check it. */
export const caslSubject = subject as (
  type: AppSubjectName,
  object: Record<string, unknown>
) => Record<string, unknown>;

/** True when every rule that grants reading is the published-only rule. */
export const readsPublishedOnly = (
  ability: AppAbility,
  model: AppSubjectName
): boolean => {
  const grants = ability
    .rulesFor("read", model)
    .filter((rule) => !rule.inverted);

  return (
    grants.length > 0 &&
    grants.every((rule) => {
      const conditions = rule.conditions as Record<string, unknown> | undefined;
      return (
        !!conditions &&
        Object.keys(conditions).length === 1 &&
        conditions.status === PublishStatus.PUBLISHED
      );
    })
  );
};
