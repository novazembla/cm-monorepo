import { AbilityBuilder, subject } from "@casl/ability";
import type { Ability } from "@casl/ability";
import { createPrismaAbility } from "@casl/prisma/runtime";

import { PublishStatus } from "../utils/enums.js";
import type { PermissionNames } from "../roles/index.js";

export type AppAction = "create" | "read" | "update" | "delete";

/**
 * What the rules are written for: the Prisma models, plus `Author`, the staff
 * list of the content forms (the rows of the user table, a name only).
 */
export type AppSubjectName =
  | "Event"
  | "Location"
  | "Tour"
  | "Page"
  | "User"
  | "Author"
  | "Image"
  | "File"
  | "Taxonomy"
  | "Term"
  | "Module"
  | "Setting"
  | "DataImport"
  | "DataExport";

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
 * Permissions that belong to the other subjects (users, images, files,
 * taxonomies, settings, imports and exports). Most are read by their rules;
 * `taxRead`, `imageRead` and `settingRead` are listed only because those reads
 * are public. Together with the permissions the content rules consume and
 * `NOT_IN_RULES` this lists every permission name.
 */
export const OTHER_SUBJECT_PERMISSIONS: PermissionNames[] = [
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
];

/** Permissions that are about the session and the token, not about records: no rule reads them. */
export const NOT_IN_RULES: PermissionNames[] = [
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

type Builder = Pick<AbilityBuilder<AppAbility>, "can" | "cannot">;
type Has = (permission: PermissionNames) => boolean;

/** The columns only a user manager may set on a user. */
const USER_MANAGEMENT_FIELDS = [
  "role",
  "userBanned",
  "ownsEventImports",
  "ownsContentOnDelete",
  "ownsSubmittedSuggestions",
];

/** Users: the own profile for everyone logged in, every user for user managers. */
const defineUserRules = (
  has: Has,
  id: number | undefined,
  can: Builder["can"],
  cannot: Builder["cannot"]
) => {
  if (has("userRead")) can("read", "User");
  else if (has("profileRead") && id !== undefined) can("read", "User", { id });

  if (has("userCreate")) can("create", "User");

  if (has("userUpdate")) can("update", "User");
  else if (has("profileUpdate") && id !== undefined) {
    can("update", "User", { id });
    cannot("update", "User", USER_MANAGEMENT_FIELDS);
  }

  if (has("userDelete")) can("delete", "User");

  // nobody bans, demotes or deletes themselves
  if (id !== undefined) {
    cannot("update", "User", ["role", "userBanned"], { id });
    cannot("delete", "User", { id });
  }

  // the author lists of the content forms: staff see everyone, contributors themselves
  if (has("eventRead") || has("userRead")) can("read", "Author");
  else if (has("eventReadOwn") && id !== undefined)
    can("read", "Author", { id });
};

/** Images and files: everybody reads, an owner changes their own, editors change every one. */
const defineMediaRules = (
  has: Has,
  id: number | undefined,
  can: Builder["can"]
) => {
  (["Image", "File"] as const).forEach((model) => {
    can("read", model);

    if (has("imageCreateOwn") && id !== undefined)
      can("create", model, { ownerId: id });

    if (has("imageDelete")) {
      can("update", model);
      can("delete", model);
    } else if (id !== undefined) {
      if (has("imageUpdateOwn")) can("update", model, { ownerId: id });
      if (has("imageDeleteOwn")) can("delete", model, { ownerId: id });
    }
  });
};

/** Taxonomies, terms, modules and settings: public to read, written with their permission. */
const defineReferenceRules = (has: Has, can: Builder["can"]) => {
  (["Taxonomy", "Term"] as const).forEach((model) => {
    can("read", model);
    if (has("taxCreate")) can("create", model);
    if (has("taxUpdate")) can("update", model);
    if (has("taxDelete")) can("delete", model);
  });

  can("read", "Module");

  can("read", "Setting");
  if (has("settingUpdate")) {
    can("create", "Setting");
    can("update", "Setting");
  }
};

/** The `type` of an import or export is the prefix of the permissions that decide it. */
const TRANSFER_TYPES = ["event", "location", "tour", "page", "user"] as const;

/**
 * Imports are for those who may update every record of their type; exports
 * follow the permissions of their type, a contributor sees and removes their
 * own.
 */
const defineTransferRules = (
  has: Has,
  id: number | undefined,
  can: Builder["can"]
) => {
  TRANSFER_TYPES.forEach((type) => {
    const p = (suffix: string) => `${type}${suffix}` as PermissionNames;

    if (has(p("Update")))
      can(["read", "create", "update", "delete"], "DataImport", { type });

    if (has(p("Read"))) can("read", "DataExport", { type });
    else if (has(p("ReadOwn")) && id !== undefined)
      can("read", "DataExport", { type, ownerId: id });

    if (has(p("Create")) && id !== undefined)
      can("create", "DataExport", { type, ownerId: id });

    if (has(p("Delete"))) can("delete", "DataExport", { type });
    else if (has(p("DeleteOwn")) && id !== undefined)
      can("delete", "DataExport", { type, ownerId: id });
  });
};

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

  defineUserRules(has, id, can, cannot);
  defineMediaRules(has, id, can);
  defineReferenceRules(has, can);
  defineTransferRules(has, id, can);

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
