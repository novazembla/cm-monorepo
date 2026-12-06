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
  NOT_IN_RULES,
  OTHER_SUBJECT_PERMISSIONS,
  PublishStatus,
  RESTRICTED_STATUSES,
  SHARE_IMAGE_FIELDS,
  caslSubject,
  contentPermissionsOf,
  createAuthenticatedApiUser,
  createShareApiUser,
  defineAbilityFor,
  defineSystemAbility,
  isShareAbility,
  readsPublishedOnly,
  roles,
  type ShareGrant,
  type AppSubjectName,
  type PermissionNames,
  type RoleNames,
} from "@culturemap/core";

const ME = 7;
const OTHER = 8;
const ROLE_NAMES: RoleNames[] = [
  "administrator",
  "editor",
  "contributor",
  "user",
  "preview",
  "refresh",
  "api",
];

/** what a preview token carries (serviceToken: the permissions that contain "Read") */
const previewPermissions = (role: RoleNames) =>
  roles.getExtendedPermissions(role).filter((p) => p.indexOf("Read") > -1);

const permissionSets: Array<[string, PermissionNames[]]> = [
  ...ROLE_NAMES.map(
    (r) => [r, roles.getExtendedPermissions(r)] as [string, PermissionNames[]]
  ),
  ["preview token of an editor", previewPermissions("editor")],
  ["preview token of a contributor", previewPermissions("contributor")],
];

const record = (model: string, overrides: Record<string, unknown> = {}) =>
  caslSubject(model as AppSubjectName, {
    id: 1,
    ownerId: ME,
    status: PublishStatus.DRAFT,
    isImported: false,
    ...overrides,
  });

describe("defineAbilityFor follows the permissions of the caller", () => {
  describe.each(permissionSets)("%s", (_name, permissions) => {
    const user = createAuthenticatedApiUser(
      ME,
      "contributor",
      [],
      permissions,
      "api"
    );
    const ability = defineAbilityFor(user);

    describe.each(CONTENT_SUBJECTS.map((s) => [s.subject, s.prefix] as const))(
      "%s",
      (model, prefix) => {
        const p = (suffix: string) => `${prefix}${suffix}` as PermissionNames;

        it("read: own = Read or ReadOwn, foreign = Read; trash needs canAccessTrash", () => {
          const editorialRead = user.can([p("Read"), p("ReadOwn")]);
          const trashOk = user.can("canAccessTrash");

          expect(ability.can("read", record(model))).toBe(editorialRead);
          expect(ability.can("read", record(model, { ownerId: OTHER }))).toBe(
            user.can(p("Read"))
          );
          expect(
            ability.can(
              "read",
              record(model, { status: PublishStatus.TRASHED })
            )
          ).toBe(editorialRead && trashOk);
          expect(
            ability.can(
              "read",
              record(model, { status: PublishStatus.DELETED, ownerId: OTHER })
            )
          ).toBe(user.can(p("Read")) && trashOk);
        });

        it("read: a foreign published record is readable unless the caller has the own-records read only", () => {
          const ownOnly = user.can(p("ReadOwn")) && !user.can(p("Read"));
          expect(
            ability.can(
              "read",
              record(model, { ownerId: OTHER, status: PublishStatus.PUBLISHED })
            )
          ).toBe(!ownOnly);
        });

        it("create: own = Create, foreign = Create and Update", () => {
          expect(ability.can("create", record(model))).toBe(
            user.can(p("Create"))
          );
          expect(ability.can("create", record(model, { ownerId: OTHER }))).toBe(
            user.can(p("Create")) && user.can(p("Update"))
          );
        });

        it("update: own = Update or UpdateOwn, foreign = Update", () => {
          expect(ability.can("update", record(model))).toBe(
            user.can([p("Update"), p("UpdateOwn")])
          );
          expect(ability.can("update", record(model, { ownerId: OTHER }))).toBe(
            user.can(p("Update"))
          );
        });

        it("delete: own = Delete or DeleteOwn, foreign = Delete", () => {
          expect(ability.can("delete", record(model))).toBe(
            user.can([p("Delete"), p("DeleteOwn")])
          );
          expect(ability.can("delete", record(model, { ownerId: OTHER }))).toBe(
            user.can(p("Delete"))
          );
        });
      }
    );
  });

  it("an anonymous caller reads published records only and writes nothing", () => {
    const ability = defineAbilityFor(null);

    CONTENT_SUBJECTS.forEach(({ subject }) => {
      expect(
        ability.can(
          "read",
          record(subject, { status: PublishStatus.PUBLISHED })
        )
      ).toBe(true);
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
        createAuthenticatedApiUser(
          ME,
          role as RoleNames,
          [],
          roles.getExtendedPermissions(role as RoleNames),
          "api"
        )
      );
      expect(readsPublishedOnly(ability, "Event")).toBe(true);
    });
    expect(readsPublishedOnly(defineAbilityFor(null), "Event")).toBe(true);
  });

  it("does not apply to callers with an editorial read permission", () => {
    ["contributor", "editor", "administrator"].forEach((role) => {
      const ability = defineAbilityFor(
        createAuthenticatedApiUser(
          ME,
          role as RoleNames,
          [],
          roles.getExtendedPermissions(role as RoleNames),
          "api"
        )
      );
      expect(readsPublishedOnly(ability, "Event")).toBe(false);
    });
  });
});

describe("contributor field rules", () => {
  const contributor = defineAbilityFor(
    createAuthenticatedApiUser(
      ME,
      "contributor",
      [],
      roles.getExtendedPermissions("contributor"),
      "api"
    )
  );
  const editor = defineAbilityFor(
    createAuthenticatedApiUser(
      ME,
      "editor",
      [],
      roles.getExtendedPermissions("editor"),
      "api"
    )
  );

  it("may set the statuses of the contributor list and no other", () => {
    CONTRIBUTOR_STATUSES.forEach((status) => {
      expect(
        contributor.can("update", record("Event", { status }), "status")
      ).toBe(true);
    });
    RESTRICTED_STATUSES.forEach((status) => {
      expect(
        contributor.can("update", record("Event", { status }), "status")
      ).toBe(false);
      expect(
        contributor.can("create", record("Event", { status }), "status")
      ).toBe(false);
      expect(editor.can("update", record("Event", { status }), "status")).toBe(
        true
      );
    });
  });

  it("the two status lists together are every PublishStatus", () => {
    const all = Object.values(PublishStatus).filter(
      (v) => typeof v === "number"
    );
    expect([...CONTRIBUTOR_STATUSES, ...RESTRICTED_STATUSES].sort()).toEqual(
      [...all].sort()
    );
  });

  it("may not change the owner, and not isImported; may change other fields", () => {
    expect(
      contributor.can("update", record("Event", { ownerId: OTHER }), "ownerId")
    ).toBe(false);
    expect(
      contributor.can(
        "update",
        record("Event", { isImported: true }),
        "isImported"
      )
    ).toBe(false);
    expect(
      contributor.can(
        "create",
        record("Event", { isImported: true }),
        "isImported"
      )
    ).toBe(false);
    expect(contributor.can("update", record("Event"), "title_de")).toBe(true);
    expect(
      editor.can("update", record("Event", { ownerId: OTHER }), "ownerId")
    ).toBe(true);
    expect(
      editor.can("update", record("Event", { isImported: true }), "isImported")
    ).toBe(true);
  });
});

describe("the conditions of the rules", () => {
  it("are equality or `in` of primitives only (the data layer turns them into a where)", () => {
    const isPrimitive = (v: unknown) =>
      ["number", "string", "boolean"].includes(typeof v);

    permissionSets.forEach(([, permissions]) => {
      const ability = defineAbilityFor(
        createAuthenticatedApiUser(ME, "contributor", [], permissions, "api")
      );

      ability.rules.forEach((rule) => {
        Object.values(
          (rule.conditions ?? {}) as Record<string, unknown>
        ).forEach((value) => {
          if (isPrimitive(value)) return;
          const keys = Object.keys(value as object);
          expect(keys).toEqual(["in"]);
          expect((value as { in: unknown[] }).in.every(isPrimitive)).toBe(true);
        });
      });
    });
  });
});

describe("the permission list", () => {
  it("every permission is consumed by the content rules or listed as read by the other rules or by no rule", () => {
    const registered = new Set<PermissionNames>();
    ROLE_NAMES.forEach((r) => {
      roles.getOwnPermissions(r).forEach((p) => {
        registered.add(p);
      });
    });

    const consumed = new Set<PermissionNames>(["canAccessTrash"]);
    CONTENT_SUBJECTS.forEach(({ prefix }) => {
      contentPermissionsOf(prefix).forEach((p) => {
        consumed.add(p);
      });
    });

    const listed = [...OTHER_SUBJECT_PERMISSIONS, ...NOT_IN_RULES];
    const unaccounted = [...registered].filter(
      (p) => !consumed.has(p) && !listed.includes(p)
    );
    expect(unaccounted).toEqual([]);

    // nothing in the lists is consumed by the content rules, and nothing in them is unknown
    expect(listed.filter((p) => consumed.has(p))).toEqual([]);
    expect(listed.filter((p) => !registered.has(p))).toEqual([]);
  });
});

/** the rules of one role for the user ME */
const abilityOf = (role: RoleNames) =>
  defineAbilityFor(
    createAuthenticatedApiUser(
      ME,
      role,
      [],
      roles.getExtendedPermissions(role),
      "api"
    )
  );

describe("users", () => {
  const admin = abilityOf("administrator");
  const editor = abilityOf("editor");
  const contributor = abilityOf("contributor");
  const user = (id: number, extra: Record<string, unknown> = {}) =>
    caslSubject("User", { id, role: "editor", userBanned: false, ...extra });

  it("an administrator reads, creates, updates and deletes other users", () => {
    (["read", "create", "update", "delete"] as const).forEach((action) => {
      expect(admin.can(action, user(OTHER))).toBe(true);
    });
    expect(admin.can("update", user(OTHER), "role")).toBe(true);
    expect(admin.can("update", user(OTHER), "userBanned")).toBe(true);
  });

  it("nobody bans, demotes or deletes themselves; the rest of the own record stays editable", () => {
    expect(admin.can("update", user(ME), "userBanned")).toBe(false);
    expect(admin.can("update", user(ME), "role")).toBe(false);
    expect(admin.can("delete", user(ME))).toBe(false);
    expect(admin.can("update", user(ME))).toBe(true);
    expect(admin.can("update", user(ME), "firstName")).toBe(true);
    expect(admin.can("update", user(ME), "password")).toBe(true);
  });

  it("everyone logged in reads and updates their own profile, but not the management columns", () => {
    [editor, contributor, abilityOf("user")].forEach((ability) => {
      expect(ability.can("read", user(ME))).toBe(true);
      expect(ability.can("update", user(ME), "email")).toBe(true);
      expect(ability.can("update", user(ME), "password")).toBe(true);
      expect(ability.can("update", user(ME), "role")).toBe(false);
      expect(ability.can("update", user(ME), "ownsContentOnDelete")).toBe(
        false
      );
      expect(ability.can("read", user(OTHER))).toBe(false);
      expect(ability.can("update", user(OTHER))).toBe(false);
      expect(ability.can("create", "User")).toBe(false);
    });
  });

  it("the author list: staff see everyone, a contributor themselves, the plain role user and guests nobody", () => {
    expect(admin.can("read", "Author")).toBe(true);
    expect(editor.can("read", caslSubject("Author", { id: OTHER }))).toBe(true);
    expect(contributor.can("read", caslSubject("Author", { id: ME }))).toBe(
      true
    );
    expect(contributor.can("read", caslSubject("Author", { id: OTHER }))).toBe(
      false
    );
    expect(abilityOf("user").can("read", "Author")).toBe(false);
    expect(defineAbilityFor(null).can("read", "Author")).toBe(false);
  });
});

describe("images and files", () => {
  const image = (ownerId: number) => caslSubject("Image", { id: 1, ownerId });

  it("an owner updates and deletes their own images, an editor every image, a guest only reads", () => {
    const contributor = abilityOf("contributor");
    const editor = abilityOf("editor");

    expect(contributor.can("update", image(ME))).toBe(true);
    expect(contributor.can("delete", image(ME))).toBe(true);
    expect(contributor.can("update", image(OTHER))).toBe(false);
    expect(contributor.can("delete", image(OTHER))).toBe(false);
    expect(contributor.can("create", image(ME))).toBe(true);
    expect(contributor.can("create", image(OTHER))).toBe(false);
    expect(editor.can("update", image(OTHER))).toBe(true);
    expect(editor.can("delete", image(OTHER))).toBe(true);

    const guest = defineAbilityFor(null);
    expect(guest.can("read", image(OTHER))).toBe(true);
    expect(guest.can("update", image(OTHER))).toBe(false);
    expect(guest.can("create", image(OTHER))).toBe(false);
    expect(abilityOf("user").can("update", image(ME))).toBe(false);
  });
});

describe("taxonomies, terms, modules and settings", () => {
  it("everybody reads; editors write taxonomies and terms; only administrators write settings", () => {
    const guest = defineAbilityFor(null);

    ["Taxonomy", "Term", "Module", "Setting"].forEach((model) => {
      expect(guest.can("read", model as AppSubjectName)).toBe(true);
    });

    ["Taxonomy", "Term"].forEach((model) => {
      (["create", "update", "delete"] as const).forEach((action) => {
        expect(abilityOf("editor").can(action, model as AppSubjectName)).toBe(
          true
        );
        expect(
          abilityOf("contributor").can(action, model as AppSubjectName)
        ).toBe(false);
        expect(guest.can(action, model as AppSubjectName)).toBe(false);
      });
    });

    expect(abilityOf("administrator").can("update", "Setting")).toBe(true);
    expect(abilityOf("administrator").can("create", "Setting")).toBe(true);
    expect(abilityOf("editor").can("update", "Setting")).toBe(false);
    expect(guest.can("update", "Setting")).toBe(false);
  });
});

describe("imports and exports", () => {
  const dataImport = (type: string) =>
    caslSubject("DataImport", { id: 1, type, ownerId: OTHER });
  const dataExport = (type: string, ownerId: number) =>
    caslSubject("DataExport", { id: 1, type, ownerId });

  it("imports are for editors and above, whoever owns them, and only of the types they may update", () => {
    ["editor", "administrator"].forEach((role) => {
      const ability = abilityOf(role as RoleNames);
      (["read", "create", "update", "delete"] as const).forEach((action) => {
        expect(ability.can(action, dataImport("event"))).toBe(true);
        expect(ability.can(action, dataImport("location"))).toBe(true);
      });
    });

    // the permission of the stored type decides: only an administrator may update users
    expect(abilityOf("editor").can("read", dataImport("user"))).toBe(false);
    expect(abilityOf("administrator").can("read", dataImport("user"))).toBe(
      true
    );
    expect(abilityOf("editor").can("read", dataImport("something-else"))).toBe(
      false
    );

    ["contributor", "user"].forEach((role) => {
      const ability = abilityOf(role as RoleNames);
      expect(ability.can("read", "DataImport")).toBe(false);
      expect(ability.can("create", dataImport("event"))).toBe(false);
    });
    expect(defineAbilityFor(null).can("read", "DataImport")).toBe(false);
  });

  it("exports: a contributor creates, reads and deletes their own, an editor every export of the types they read", () => {
    const contributor = abilityOf("contributor");
    const editor = abilityOf("editor");

    ["event", "location"].forEach((type) => {
      expect(contributor.can("create", dataExport(type, ME))).toBe(true);
      expect(contributor.can("read", dataExport(type, ME))).toBe(true);
      expect(contributor.can("delete", dataExport(type, ME))).toBe(true);
      expect(contributor.can("read", dataExport(type, OTHER))).toBe(false);
      expect(contributor.can("delete", dataExport(type, OTHER))).toBe(false);
      expect(editor.can("read", dataExport(type, OTHER))).toBe(true);
      expect(editor.can("delete", dataExport(type, OTHER))).toBe(true);
    });

    expect(editor.can("read", dataExport("user", OTHER))).toBe(false);
    expect(contributor.can("create", dataExport("user", ME))).toBe(false);
    expect(abilityOf("user").can("read", "DataExport")).toBe(false);
  });
});

describe("defineSystemAbility", () => {
  it("can do everything on every content subject", () => {
    const ability = defineSystemAbility();

    CONTENT_SUBJECTS.forEach(({ subject }) => {
      (["create", "read", "update", "delete"] as const).forEach((action) => {
        expect(
          ability.can(
            action,
            record(subject, { ownerId: OTHER, status: PublishStatus.REJECTED })
          )
        ).toBe(true);
        expect(ability.can(action, record(subject), "status")).toBe(true);
      });
    });
  });
});

describe("share grant", () => {
  const grant: ShareGrant = {
    subject: "Location",
    recordId: 5,
    creatorId: OTHER,
    imageIds: [11, 12, 14],
    editableImageIds: [11, 12],
  };
  const shareAbility = (g: ShareGrant = grant) =>
    defineAbilityFor(createShareApiUser(g, "backend"));
  const shared = (overrides: Record<string, unknown> = {}) =>
    caslSubject("Location", {
      id: 5,
      ownerId: ME,
      status: PublishStatus.PUBLISHED,
      isImported: false,
      ...overrides,
    });
  const image = (id: number, ownerId = ME) =>
    caslSubject("Image", { id, ownerId });
  const allStatuses = Object.values(PublishStatus).filter(
    (v) => typeof v === "number"
  ) as PublishStatus[];

  it("the role has no account behind it: id 0, the share grant on the user", () => {
    const user = createShareApiUser(grant, "backend");

    expect(user.id).toBe(0);
    expect(user.role).toBe("share");
    expect(user.share).toEqual(grant);
    expect(user.can("locationUpdateOwn")).toBe(true);
    expect(user.can("locationUpdate")).toBe(false);
  });

  it("reads the shared record in every stage but trashed and deleted", () => {
    const ability = shareAbility();

    [
      PublishStatus.DRAFT,
      PublishStatus.FORREVIEW,
      PublishStatus.PUBLISHED,
      PublishStatus.REJECTED,
    ].forEach((status) => {
      expect(ability.can("read", shared({ status }))).toBe(true);
    });
    [PublishStatus.TRASHED, PublishStatus.DELETED].forEach((status) => {
      expect(ability.can("read", shared({ status }))).toBe(false);
    });
  });

  it("reads published content of others and no other draft, whoever owns it", () => {
    const ability = shareAbility();

    expect(
      ability.can("read", shared({ id: 6, status: PublishStatus.PUBLISHED }))
    ).toBe(true);
    expect(
      ability.can("read", shared({ id: 6, status: PublishStatus.DRAFT }))
    ).toBe(false);
    expect(
      ability.can(
        "read",
        caslSubject("Event", { id: 5, status: PublishStatus.DRAFT })
      )
    ).toBe(false);
    expect(
      ability.can(
        "read",
        caslSubject("Event", { id: 5, status: PublishStatus.PUBLISHED })
      )
    ).toBe(true);
  });

  it("updates the shared record and no other record of any subject", () => {
    const ability = shareAbility();

    expect(ability.can("update", shared())).toBe(true);
    expect(ability.can("update", shared({ id: 6 }))).toBe(false);
    expect(
      ability.can("update", caslSubject("Event", { id: 5, ownerId: ME }))
    ).toBe(false);
    ["Tour", "Page"].forEach((model) => {
      expect(
        ability.can("update", caslSubject(model as AppSubjectName, { id: 5 }))
      ).toBe(false);
    });
  });

  it("an event link updates the event and not the location of the same id", () => {
    const ability = shareAbility({ ...grant, subject: "Event" });

    expect(
      ability.can("update", caslSubject("Event", { id: 5, ownerId: ME }))
    ).toBe(true);
    expect(ability.can("update", shared())).toBe(false);
  });

  it("creates and deletes no record", () => {
    const ability = shareAbility();

    CONTENT_SUBJECTS.forEach(({ subject }) => {
      expect(ability.can("create", record(subject, { id: 5 }))).toBe(false);
      expect(ability.can("delete", record(subject, { id: 5 }))).toBe(false);
    });
    expect(ability.can("delete", shared())).toBe(false);
  });

  it("sets the status FORREVIEW and no other", () => {
    const ability = shareAbility();

    allStatuses.forEach((status) => {
      expect(ability.can("update", shared({ status }), "status")).toBe(
        status === PublishStatus.FORREVIEW
      );
    });
  });

  it("changes neither the owner nor the imported flag, but the other fields", () => {
    const eventGrant: ShareGrant = { ...grant, subject: "Event" };
    const event = caslSubject("Event", { id: 5, ownerId: ME });

    expect(shareAbility().can("update", shared(), "ownerId")).toBe(false);
    expect(shareAbility(eventGrant).can("update", event, "ownerId")).toBe(
      false
    );
    expect(shareAbility(eventGrant).can("update", event, "isImported")).toBe(
      false
    );
    expect(shareAbility().can("update", shared(), "title_de")).toBe(true);
    expect(shareAbility(eventGrant).can("update", event, "title_de")).toBe(
      true
    );
  });

  it("changes and deletes only the images attached to the record, whoever owns them", () => {
    const ability = shareAbility();

    [11, 12].forEach((id) => {
      expect(ability.can("update", image(id, OTHER))).toBe(true);
      expect(ability.can("delete", image(id, OTHER))).toBe(true);
    });
    expect(ability.can("update", image(13, ME))).toBe(false);
    expect(ability.can("delete", image(13, ME))).toBe(false);
  });

  it("deletes an attached image that another record also uses, but never edits it", () => {
    const ability = shareAbility();

    expect(ability.can("delete", image(14, OTHER))).toBe(true);
    expect(ability.can("update", image(14, OTHER))).toBe(false);
    SHARE_IMAGE_FIELDS.forEach((field) => {
      expect(ability.can("update", image(14, OTHER), field)).toBe(false);
    });
  });

  it("changes only the texts, the crop and the order of an attached image", () => {
    const ability = shareAbility();

    SHARE_IMAGE_FIELDS.forEach((field) => {
      expect(ability.can("update", image(11), field)).toBe(true);
    });
    ["ownerId", "status", "meta", "nanoid", "type"].forEach((field) => {
      expect(ability.can("update", image(11), field)).toBe(false);
    });
  });

  it("creates an image only for the owner that the grant names", () => {
    const ability = shareAbility();

    expect(ability.can("create", image(99, OTHER))).toBe(true);
    expect(ability.can("create", image(99, ME))).toBe(false);
  });

  it("a record without images gets no image change rule", () => {
    const ability = shareAbility({
      ...grant,
      imageIds: [],
      editableImageIds: [],
    });

    expect(ability.can("update", image(11))).toBe(false);
    expect(ability.can("delete", image(11))).toBe(false);
    expect(ability.can("create", image(99, OTHER))).toBe(true);
  });

  it("touches nothing on users, authors, imports, exports, files and settings", () => {
    const ability = shareAbility();

    (["read", "create", "update", "delete"] as const).forEach((action) => {
      expect(ability.can(action, "User")).toBe(false);
      expect(ability.can(action, "Author")).toBe(false);
      expect(ability.can(action, "DataImport")).toBe(false);
      expect(ability.can(action, "DataExport")).toBe(false);
    });
    ["create", "update", "delete"].forEach((action) => {
      expect(ability.can(action as "create", "File")).toBe(false);
      expect(ability.can(action as "create", "Setting")).toBe(false);
      expect(ability.can(action as "create", "Taxonomy")).toBe(false);
      expect(ability.can(action as "create", "Term")).toBe(false);
    });
  });

  it("reads the public reference data and images", () => {
    const ability = shareAbility();

    ["Taxonomy", "Term", "Module", "Setting", "Image", "File"].forEach(
      (model) => {
        expect(ability.can("read", model as AppSubjectName)).toBe(true);
      }
    );
  });

  it("a grant for a preview reads the record and changes nothing", () => {
    const ability = shareAbility({ ...grant, previewOnly: true });

    expect(ability.can("read", shared({ status: PublishStatus.DRAFT }))).toBe(
      true
    );
    expect(ability.can("read", shared({ status: PublishStatus.TRASHED }))).toBe(
      false
    );
    expect(ability.can("update", shared())).toBe(false);
    expect(ability.can("create", image(99, OTHER))).toBe(false);
    expect(ability.can("update", image(11))).toBe(false);
    expect(ability.can("delete", image(11))).toBe(false);
  });

  it("is told from the other rule sets by `isShareAbility`", () => {
    expect(isShareAbility(shareAbility())).toBe(true);
    expect(isShareAbility(shareAbility({ ...grant, previewOnly: true }))).toBe(
      true
    );
    expect(isShareAbility(defineAbilityFor(null))).toBe(false);
    expect(isShareAbility(defineSystemAbility())).toBe(false);
    ["administrator", "editor", "contributor", "user"].forEach((role) => {
      expect(isShareAbility(abilityOf(role as RoleNames))).toBe(false);
    });
  });

  it("reads more than the published records of the shared subject only", () => {
    expect(readsPublishedOnly(shareAbility(), "Location")).toBe(false);
    expect(readsPublishedOnly(shareAbility(), "Event")).toBe(true);
  });

  it("uses equality and `in` of primitives only", () => {
    const isPrimitive = (v: unknown) =>
      ["number", "string", "boolean"].includes(typeof v);

    [shareAbility(), shareAbility({ ...grant, previewOnly: true })].forEach(
      (ability) => {
        ability.rules.forEach((rule) => {
          Object.values(
            (rule.conditions ?? {}) as Record<string, unknown>
          ).forEach((value) => {
            if (isPrimitive(value)) return;
            expect(Object.keys(value as object)).toEqual(["in"]);
            expect((value as { in: unknown[] }).in.every(isPrimitive)).toBe(
              true
            );
          });
        });
      }
    );
  });
});
