/**
 * Contributors updating their own locations, tours and pages: the `owner` JSON input
 * must not write to the owner's user record, must not hand the record to another user,
 * and must not publish it (the same rules the event mutations should follow).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { contentPage, contentTour } from "./helpers";
import { createPayload } from "../events/documents";
import { expectFound } from "../../support/graphql-result";

const ml = (s: string) => ({ de: s, en: s });

type Kind = "location" | "tour" | "page";

const MUTATION: Record<Kind, string> = {
  location:
    "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }",
  tour: "mutation ($id: Int!, $data: TourUpsertInput!) { tourUpdate(id: $id, data: $data) { id } }",
  page: "mutation ($id: Int!, $data: PageUpsertInput!) { pageUpdate(id: $id, data: $data) { id } }",
};

/** A DRAFT record of the given kind owned by the baseline contributor, and its update payload base. */
async function ownDraft(kind: Kind) {
  const ownerId = getBaseline().users.contributor.id;
  if (kind === "location") {
    const { id } = await getFactories().location({
      ownerId,
      status: PublishStatus.DRAFT,
    });
    const row = expectFound(
      await testDb().location.findUnique({ where: { id } }),
      "location"
    );
    return {
      id,
      data: {
        title: ml(row.title_de),
        slug: { de: row.slug_de, en: row.slug_en },
        status: PublishStatus.DRAFT,
      },
    };
  }
  if (kind === "tour") {
    const t = await contentTour({ ownerId, status: PublishStatus.DRAFT });
    return {
      id: t.id,
      data: {
        title: ml("Tour"),
        slug: t.slug,
        duration: ml(""),
        distance: ml(""),
        teaser: ml(""),
        description: ml(""),
        path: {},
        status: PublishStatus.DRAFT,
        orderNumber: 1,
      },
    };
  }
  const p = await contentPage({ ownerId, status: PublishStatus.DRAFT });
  return {
    id: p.id,
    data: {
      title: ml("Seite"),
      slug: p.slug,
      intro: ml(""),
      content: ml(""),
      status: PublishStatus.DRAFT,
    },
  };
}

const ownerOf = async (kind: Kind, id: number) =>
  kind === "location"
    ? (await testDb().location.findUnique({ where: { id } }))?.ownerId
    : kind === "tour"
      ? (await testDb().tour.findUnique({ where: { id } }))?.ownerId
      : (await testDb().page.findUnique({ where: { id } }))?.ownerId;

const statusOf = async (kind: Kind, id: number) =>
  kind === "location"
    ? (await testDb().location.findUnique({ where: { id } }))?.status
    : kind === "tour"
      ? (await testDb().tour.findUnique({ where: { id } }))?.status
      : (await testDb().page.findUnique({ where: { id } }))?.status;

async function ownConnectSaves(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  const res = await api.gql(
    MUTATION[kind],
    {
      id: own.id,
      data: { ...own.data, owner: { connect: { id: contributor.user.id } } },
    },
    { as: contributor }
  );
  expect(res.errors).toBeUndefined();
  expect(await ownerOf(kind, own.id)).toBe(contributor.user.id);
}

async function nestedOwnerUpdateKeepsRole(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  await api.gql(
    MUTATION[kind],
    {
      id: own.id,
      data: { ...own.data, owner: { update: { role: "administrator" } } },
    },
    { as: contributor }
  );
  expect(
    (await testDb().user.findUnique({ where: { id: contributor.user.id } }))
      ?.role
  ).toBe("contributor");
}

async function ownerConnectKeepsOwner(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  await api.gql(
    MUTATION[kind],
    {
      id: own.id,
      data: {
        ...own.data,
        owner: { connect: { id: getBaseline().users.editor.id } },
      },
    },
    { as: contributor }
  );
  expect(await ownerOf(kind, own.id)).toBe(contributor.user.id);
}

async function publishKeepsDraft(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  await api.gql(
    MUTATION[kind],
    {
      id: own.id,
      data: {
        ...own.data,
        status: PublishStatus.PUBLISHED,
        owner: { connect: { id: contributor.user.id } },
      },
    },
    { as: contributor }
  );
  expect(await statusOf(kind, own.id)).toBe(PublishStatus.DRAFT);
}

describe("contributor updates an own location", () => {
  it("a contributor saves an own location with owner.connect to themselves", () =>
    ownConnectSaves("location"));
  it("KB-306 a contributor cannot make themselves administrator via locationUpdate owner.update (role unchanged)", () =>
    nestedOwnerUpdateKeepsRole("location"));
  it("KB-307 a contributor cannot hand an own location to another user via owner.connect", () =>
    ownerConnectKeepsOwner("location"));
  it("KB-308 a contributor cannot publish an own DRAFT location (status stays DRAFT)", () =>
    publishKeepsDraft("location"));
});

describe("contributor updates an own tour", () => {
  it("a contributor saves an own tour with owner.connect to themselves", () =>
    ownConnectSaves("tour"));
  it("KB-309 a contributor cannot make themselves administrator via tourUpdate owner.update (role unchanged)", () =>
    nestedOwnerUpdateKeepsRole("tour"));
  it("KB-310 a contributor cannot hand an own tour to another user via owner.connect", () =>
    ownerConnectKeepsOwner("tour"));
  it("KB-311 a contributor cannot publish an own DRAFT tour (status stays DRAFT)", () =>
    publishKeepsDraft("tour"));
});

describe("contributor updates an own page", () => {
  it("a contributor saves an own page with owner.connect to themselves", () =>
    ownConnectSaves("page"));
  it("KB-312 a contributor cannot make themselves administrator via pageUpdate owner.update (role unchanged)", () =>
    nestedOwnerUpdateKeepsRole("page"));
  it("KB-313 a contributor cannot hand an own page to another user via owner.connect", () =>
    ownerConnectKeepsOwner("page"));
  it("KB-314 a contributor cannot publish an own DRAFT page (status stays DRAFT)", () =>
    publishKeepsDraft("page"));
});

// ---- the rules on the allowed side and for editors (variants of KB-306…KB-314; a contributor's save of an own PUBLISHED record sends it back to review) ----

const KINDS: Kind[] = ["location", "tour", "page"];

type ModelDelegate = {
  update: (args: {
    where: { id: number };
    data: Record<string, unknown>;
  }) => Promise<unknown>;
  count: () => Promise<number>;
  findUniqueOrThrow: (args: {
    where: { id: number };
  }) => Promise<{ heroImageId: number | null }>;
};

const modelOf = (kind: Kind): ModelDelegate =>
  kind === "location"
    ? testDb().location
    : kind === "tour"
      ? testDb().tour
      : testDb().page;

/** A record of the given kind owned by the baseline contributor, in the given status. */
async function ownRecord(kind: Kind, status: number) {
  const own = await ownDraft(kind);
  if (status !== PublishStatus.DRAFT) {
    await modelOf(kind).update({ where: { id: own.id }, data: { status } });
  }
  return own;
}

describe.each(KINDS)(
  "rules of %s updates (API-D4 and the owner input)",
  (kind) => {
    it(`a contributor re-saving an own ${kind} that an editor published, status unchanged, sends it back to review (FORREVIEW)`, async () => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.PUBLISHED);
      const contributor = await api.loginAs("contributor");

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            status: PublishStatus.PUBLISHED,
            owner: { connect: { id: contributor.user.id } },
          },
        },
        { as: contributor }
      );

      expect(res.errors).toBeUndefined();
      expect(await statusOf(kind, own.id)).toBe(PublishStatus.FORREVIEW);
    });

    it(`a contributor saves an own ${kind} as FORREVIEW and the status is stored as sent`, async () => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.DRAFT);
      const contributor = await api.loginAs("contributor");

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            status: PublishStatus.FORREVIEW,
            owner: { connect: { id: contributor.user.id } },
          },
        },
        { as: contributor }
      );

      expect(res.errors).toBeUndefined();
      expect(await statusOf(kind, own.id)).toBe(PublishStatus.FORREVIEW);
    });

    it(`an editor re-saving a PUBLISHED ${kind} keeps it PUBLISHED`, async () => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.PUBLISHED);
      const editor = await api.loginAs("editor");

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            status: PublishStatus.PUBLISHED,
            owner: { connect: { id: getBaseline().users.contributor.id } },
          },
        },
        { as: editor }
      );

      expect(res.errors).toBeUndefined();
      expect(await statusOf(kind, own.id)).toBe(PublishStatus.PUBLISHED);
    });

    it(`an editor hands a ${kind} to another user with owner.connect`, async () => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.DRAFT);
      const editor = await api.loginAs("editor");
      const admin = getBaseline().users.administrator.id;

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: { ...own.data, owner: { connect: { id: admin } } },
        },
        { as: editor }
      );

      expect(res.errors).toBeUndefined();
      expect(await ownerOf(kind, own.id)).toBe(admin);
    });

    it(`an editor's ${kind} update with owner.update is rejected and the owner's role stays`, async () => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.DRAFT);
      const editor = await api.loginAs("editor");
      const contributorId = getBaseline().users.contributor.id;

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            title: ml("Neu"),
            owner: { update: { role: "administrator" } },
          },
        },
        { as: editor }
      );

      expect(res.errors?.length ?? 0).toBeGreaterThan(0);
      expect(
        (await testDb().user.findUnique({ where: { id: contributorId } }))?.role
      ).toBe("contributor");
    });

    it(`a contributor's ${kind} update with owner: { connect, update } is rejected`, async () => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.DRAFT);
      const contributor = await api.loginAs("contributor");

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            owner: {
              connect: { id: contributor.user.id },
              update: { role: "administrator" },
            },
          },
        },
        { as: contributor }
      );

      expect(res.errors?.length ?? 0).toBeGreaterThan(0);
      expect(
        (await testDb().user.findUnique({ where: { id: contributor.user.id } }))
          ?.role
      ).toBe("contributor");
    });

    it(`a contributor's update of a foreign ${kind} answers FORBIDDEN and changes nothing`, async () => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.DRAFT);
      await modelOf(kind).update({
        where: { id: own.id },
        data: { ownerId: getBaseline().users.editor.id },
      });
      const contributor = await api.loginAs("contributor");

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            title: ml("Gekapert"),
            owner: { connect: { id: contributor.user.id } },
          },
        },
        { as: contributor }
      );

      expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
      expect(await ownerOf(kind, own.id)).toBe(getBaseline().users.editor.id);
    });
  }
);

const CREATE_MUTATION: Record<Kind, string> = {
  location:
    "mutation ($data: LocationUpsertInput!) { locationCreate(data: $data) { id } }",
  tour: "mutation ($data: TourUpsertInput!) { tourCreate(data: $data) { id } }",
  page: "mutation ($data: PageUpsertInput!) { pageCreate(data: $data) { id } }",
};

describe.each(KINDS)("owner input of %s creates", (kind) => {
  it.each([
    [
      "owner.create",
      { create: { email: "neu@example.org", role: "administrator" } },
    ],
    ["owner.update", { update: { role: "administrator" } }],
    [
      "owner.connectOrCreate",
      {
        connectOrCreate: {
          where: { id: 1 },
          create: { email: "x@example.org" },
        },
      },
    ],
  ])(
    `an editor's ${kind}Create with %s is rejected as invalid input, nothing is created`,
    async (_name, owner) => {
      const api = await startTestApi();
      const own = await ownRecord(kind, PublishStatus.DRAFT);
      const editor = await api.loginAs("editor");
      const usersBefore = await testDb().user.count();
      const countBefore = await modelOf(kind).count();

      const res = await api.gql(
        CREATE_MUTATION[kind],
        {
          data: {
            ...own.data,
            slug: { de: "neu-angelegt", en: "newly-created" },
            owner,
          },
        },
        { as: editor }
      );

      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(await modelOf(kind).count()).toBe(countBefore);
      expect(await testDb().user.count()).toBe(usersBefore);
    }
  );
});

describe("a create or update without owner", () => {
  const EVENT_CREATE =
    "mutation ($data: EventUpsertInput!) { eventCreate(data: $data) { id } }";

  it.each(["editor", "contributor"] as const)(
    'a %s\'s locationCreate and eventCreate without owner answer BAD_USER_INPUT "Invalid owner input" and create nothing',
    async (role) => {
      const api = await startTestApi();
      const session = await api.loginAs(role);
      const own = await ownRecord("location", PublishStatus.DRAFT);
      const { owner: _owner, ...event } = createPayload({
        ownerId: session.user.id,
      }) as { owner: unknown };
      const locations = await testDb().location.count();
      const events = await testDb().event.count();

      const location = await api.gql(
        CREATE_MUTATION.location,
        {
          data: {
            ...own.data,
            slug: { de: "ohne-owner", en: "without-owner" },
          },
        },
        { as: session }
      );
      const created = await api.gql(
        EVENT_CREATE,
        { data: event },
        { as: session }
      );

      for (const res of [location, created]) {
        expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
        expect(res.errors?.[0]?.message).toBe("Invalid owner input");
      }
      expect(await testDb().location.count()).toBe(locations);
      expect(await testDb().event.count()).toBe(events);
    }
  );

  it("a locationUpdate without owner keeps the stored owner", async () => {
    const api = await startTestApi();
    const own = await ownDraft("location");
    const editor = await api.loginAs("editor");
    const before = (
      await testDb().location.findUniqueOrThrow({ where: { id: own.id } })
    ).ownerId;

    const res = await api.gql(
      MUTATION.location,
      { id: own.id, data: { ...own.data, title: ml("Ohne Owner") } },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findUniqueOrThrow({
      where: { id: own.id },
    });
    expect(row.ownerId).toBe(before);
    expect(row.title_de).toBe("Ohne Owner");
  });
});

// ---- nested operations on the hero image of an own tour or page (cross-cutting variants) ----

describe.each(["tour", "page"] as const)(
  "hero image input of an own %s (contributor)",
  (kind) => {
    it(`a contributor cannot make themselves administrator through the hero image of an own ${kind} (role unchanged)`, async () => {
      const api = await startTestApi();
      const own = await ownDraft(kind);
      const contributor = await api.loginAs("contributor");
      const image = await getFactories().image({
        ownerId: contributor.user.id,
      });

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            owner: { connect: { id: contributor.user.id } },
            heroImage: {
              connect: { id: image.id },
              update: { owner: { update: { role: "administrator" } } },
            },
          },
        },
        { as: contributor }
      );

      expect(
        (await testDb().user.findUnique({ where: { id: contributor.user.id } }))
          ?.role
      ).toBe("contributor");
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    });

    it(`a contributor cannot rewrite another user's image through the hero image input of an own ${kind}`, async () => {
      const api = await startTestApi();
      const own = await ownDraft(kind);
      const contributor = await api.loginAs("contributor");
      const foreign = await getFactories().image({
        ownerId: getBaseline().users.editor.id,
        alt: { de: "Original", en: "Original" },
      });
      const before = await testDb().image.findUniqueOrThrow({
        where: { id: foreign.id },
      });

      await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            owner: { connect: { id: contributor.user.id } },
            heroImage: {
              connect: { id: foreign.id },
              update: {
                alt_de: "Gekapert",
                status: 6,
                meta: { originalFilePath: "/tmp/elsewhere.jpg" },
              },
            },
          },
        },
        { as: contributor }
      );

      const after = await testDb().image.findUniqueOrThrow({
        where: { id: foreign.id },
      });
      expect({
        status: after.status,
        alt_de: after.alt_de,
        meta: after.meta,
      }).toEqual({
        status: before.status,
        alt_de: before.alt_de,
        meta: before.meta,
      });
    });

    it(`a contributor saves an own ${kind} with an own hero image in the shape the admin app sends`, async () => {
      const api = await startTestApi();
      const own = await ownDraft(kind);
      const contributor = await api.loginAs("contributor");
      const image = await getFactories().image({
        ownerId: contributor.user.id,
      });

      const res = await api.gql(
        MUTATION[kind],
        {
          id: own.id,
          data: {
            ...own.data,
            owner: { connect: { id: contributor.user.id } },
            heroImage: {
              connect: { id: image.id },
              update: {
                cropPosition: 1,
                alt_de: "Bild",
                alt_en: "Image",
                credits_de: "",
                credits_en: "",
              },
            },
          },
        },
        { as: contributor }
      );

      expect(res.errors).toBeUndefined();
      expect(
        (await modelOf(kind).findUniqueOrThrow({ where: { id: own.id } }))
          .heroImageId
      ).toBe(image.id);
    });
  }
);
