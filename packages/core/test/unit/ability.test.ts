/**
 * The rules of `defineAbilityFor` / `defineSystemAbility`: every role and a preview permission set
 * against every content permission, on an own and a foreign record, must give the answer of
 * `apiUser.can(permission)`; plus the contributor field rules, the shape of the conditions and
 * the exhaustiveness of the permission list.
 *
 * Targets:
 * - packages/core/src/ability/index.ts › defineAbilityFor
 * - packages/core/src/ability/index.ts › defineSystemAbility
 * - packages/core/src/ability/index.ts › readsPublishedOnly
 */
import { describe, expect, it } from "vitest";
import {
  CONTENT_SUBJECTS,
  CONTRIBUTOR_STATUSES,
  NOT_YET_MAPPED,
  PublishStatus,
  RESTRICTED_STATUSES,
  caslSubject,
  contentPermissionsOf,
  createAuthenticatedApiUser,
  defineAbilityFor,
  defineSystemAbility,
  readsPublishedOnly,
  roles,
  type PermissionNames,
  type RoleNames,
} from "@culturemap/core";

const ME = 7;
const OTHER = 8;
const ROLE_NAMES: RoleNames[] = ["administrator", "editor", "contributor", "user", "preview", "refresh", "api"];

/** what a preview token carries (serviceToken: the permissions that contain "Read") */
const previewPermissions = (role: RoleNames) =>
  roles.getExtendedPermissions(role).filter((p) => p.indexOf("Read") > -1);

const permissionSets: Array<[string, PermissionNames[]]> = [
  ...ROLE_NAMES.map((r) => [r, roles.getExtendedPermissions(r)] as [string, PermissionNames[]]),
  ["preview token of an editor", previewPermissions("editor")],
  ["preview token of a contributor", previewPermissions("contributor")],
];

const record = (model: string, overrides: Record<string, unknown> = {}) =>
  caslSubject(model as any, { id: 1, ownerId: ME, status: PublishStatus.DRAFT, isImported: false, ...overrides });

describe("defineAbilityFor follows the permissions of the caller", () => {
  describe.each(permissionSets)("%s", (_name, permissions) => {
    const user = createAuthenticatedApiUser(ME, "contributor", [], permissions, "api");
    const ability = defineAbilityFor(user);

    describe.each(CONTENT_SUBJECTS.map((s) => [s.subject, s.prefix] as const))("%s", (model, prefix) => {
      const p = (suffix: string) => `${prefix}${suffix}` as PermissionNames;

      it("read: own = Read or ReadOwn, foreign = Read; trash needs canAccessTrash", () => {
        const editorialRead = user.can([p("Read"), p("ReadOwn")]);
        const trashOk = user.can("canAccessTrash");

        expect(ability.can("read", record(model))).toBe(editorialRead);
        expect(ability.can("read", record(model, { ownerId: OTHER }))).toBe(user.can(p("Read")));
        expect(ability.can("read", record(model, { status: PublishStatus.TRASHED }))).toBe(editorialRead && trashOk);
        expect(ability.can("read", record(model, { status: PublishStatus.DELETED, ownerId: OTHER }))).toBe(
          user.can(p("Read")) && trashOk
        );
      });

      it("read: a foreign published record is readable unless the caller has the own-records read only", () => {
        const ownOnly = user.can(p("ReadOwn")) && !user.can(p("Read"));
        expect(ability.can("read", record(model, { ownerId: OTHER, status: PublishStatus.PUBLISHED }))).toBe(!ownOnly);
      });

      it("create: own = Create, foreign = Create and Update", () => {
        expect(ability.can("create", record(model))).toBe(user.can(p("Create")));
        expect(ability.can("create", record(model, { ownerId: OTHER }))).toBe(
          user.can(p("Create")) && user.can(p("Update"))
        );
      });

      it("update: own = Update or UpdateOwn, foreign = Update", () => {
        expect(ability.can("update", record(model))).toBe(user.can([p("Update"), p("UpdateOwn")]));
        expect(ability.can("update", record(model, { ownerId: OTHER }))).toBe(user.can(p("Update")));
      });

      it("delete: own = Delete or DeleteOwn, foreign = Delete", () => {
        expect(ability.can("delete", record(model))).toBe(user.can([p("Delete"), p("DeleteOwn")]));
        expect(ability.can("delete", record(model, { ownerId: OTHER }))).toBe(user.can(p("Delete")));
      });
    });
  });

  it("an anonymous caller reads published records only and writes nothing", () => {
    const ability = defineAbilityFor(null);

    CONTENT_SUBJECTS.forEach(({ subject }) => {
      expect(ability.can("read", record(subject, { status: PublishStatus.PUBLISHED }))).toBe(true);
      expect(ability.can("read", record(subject))).toBe(false);
      expect(ability.can("create", record(subject))).toBe(false);
      expect(ability.can("update", record(subject))).toBe(false);
      expect(ability.can("delete", record(subject))).toBe(false);
    });
  });
});

describe("the published read rule", () => {
  it("is the only read rule of callers without the model's Read or ReadOwn permission", () => {
    ["user", "preview", "refresh", "api"].forEach((role) => {
      const ability = defineAbilityFor(
        createAuthenticatedApiUser(ME, role as RoleNames, [], roles.getExtendedPermissions(role as RoleNames), "api")
      );
      expect(readsPublishedOnly(ability, "Event")).toBe(true);
    });
    expect(readsPublishedOnly(defineAbilityFor(null), "Event")).toBe(true);
  });

  it("does not apply to callers with an editorial read permission", () => {
    ["contributor", "editor", "administrator"].forEach((role) => {
      const ability = defineAbilityFor(
        createAuthenticatedApiUser(ME, role as RoleNames, [], roles.getExtendedPermissions(role as RoleNames), "api")
      );
      expect(readsPublishedOnly(ability, "Event")).toBe(false);
    });
  });
});

describe("contributor field rules", () => {
  const contributor = defineAbilityFor(
    createAuthenticatedApiUser(ME, "contributor", [], roles.getExtendedPermissions("contributor"), "api")
  );
  const editor = defineAbilityFor(
    createAuthenticatedApiUser(ME, "editor", [], roles.getExtendedPermissions("editor"), "api")
  );

  it("may set the statuses of the contributor list and no other", () => {
    CONTRIBUTOR_STATUSES.forEach((status) =>
      expect(contributor.can("update", record("Event", { status }), "status")).toBe(true)
    );
    RESTRICTED_STATUSES.forEach((status) => {
      expect(contributor.can("update", record("Event", { status }), "status")).toBe(false);
      expect(contributor.can("create", record("Event", { status }), "status")).toBe(false);
      expect(editor.can("update", record("Event", { status }), "status")).toBe(true);
    });
  });

  it("the two status lists together are every PublishStatus", () => {
    const all = Object.values(PublishStatus).filter((v) => typeof v === "number");
    expect([...CONTRIBUTOR_STATUSES, ...RESTRICTED_STATUSES].sort()).toEqual([...all].sort());
  });

  it("may not change the owner, and not isImported; may change other fields", () => {
    expect(contributor.can("update", record("Event", { ownerId: OTHER }), "ownerId")).toBe(false);
    expect(contributor.can("update", record("Event", { isImported: true }), "isImported")).toBe(false);
    expect(contributor.can("create", record("Event", { isImported: true }), "isImported")).toBe(false);
    expect(contributor.can("update", record("Event"), "title_de")).toBe(true);
    expect(editor.can("update", record("Event", { ownerId: OTHER }), "ownerId")).toBe(true);
    expect(editor.can("update", record("Event", { isImported: true }), "isImported")).toBe(true);
  });
});

describe("the conditions of the rules", () => {
  it("are equality or `in` of primitives only (the data layer turns them into a where)", () => {
    const isPrimitive = (v: unknown) => ["number", "string", "boolean"].includes(typeof v);

    permissionSets.forEach(([, permissions]) => {
      const ability = defineAbilityFor(createAuthenticatedApiUser(ME, "contributor", [], permissions, "api"));

      ability.rules.forEach((rule) => {
        Object.values((rule.conditions ?? {}) as Record<string, unknown>).forEach((value) => {
          if (isPrimitive(value)) return;
          const keys = Object.keys(value as object);
          expect(keys).toEqual(["in"]);
          expect(((value as any).in as unknown[]).every(isPrimitive)).toBe(true);
        });
      });
    });
  });
});

describe("the permission list", () => {
  it("every permission is consumed by the content rules or listed as not yet mapped", () => {
    const registered = new Set<PermissionNames>();
    ROLE_NAMES.forEach((r) => roles.getOwnPermissions(r).forEach((p) => registered.add(p)));

    const consumed = new Set<PermissionNames>(["canAccessTrash"]);
    CONTENT_SUBJECTS.forEach(({ prefix }) => contentPermissionsOf(prefix).forEach((p) => consumed.add(p)));

    const unaccounted = [...registered].filter((p) => !consumed.has(p) && !NOT_YET_MAPPED.includes(p));
    expect(unaccounted).toEqual([]);

    // nothing in the not-yet-mapped list is consumed, and nothing in it is unknown
    expect(NOT_YET_MAPPED.filter((p) => consumed.has(p))).toEqual([]);
    expect(NOT_YET_MAPPED.filter((p) => !registered.has(p))).toEqual([]);
  });
});

describe("defineSystemAbility", () => {
  it("can do everything on every content subject", () => {
    const ability = defineSystemAbility();

    CONTENT_SUBJECTS.forEach(({ subject }) => {
      (["create", "read", "update", "delete"] as const).forEach((action) => {
        expect(ability.can(action, record(subject, { ownerId: OTHER, status: PublishStatus.REJECTED }))).toBe(true);
        expect(ability.can(action, record(subject), "status")).toBe(true);
      });
    });
  });
});
