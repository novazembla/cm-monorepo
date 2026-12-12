/**
 * `eventDuplicate`: the copy of an event, made in one transaction (rules: content.md "Duplicating an event").
 * Roles: who may copy (those who may update the source), the copy's fields one by one, the slugs of repeated
 * copies, the own place with hero image and gallery, an imported source, and the rollback.
 */
import { expectData } from "../../support/graphql-result";
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { eventDuplicateMutationGQL } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { apiModule, failCall } from "../../support/interleave";

const FULL = {
  street1: "Hauptstr.",
  houseNumber: "7",
  postCode: "10115",
  city: "Berlin",
  street2: "Hinterhof",
  co: "Verein",
};

const copyOf = (id: number) =>
  testDb().event.findUniqueOrThrow({
    where: { id },
    include: {
      dates: { orderBy: { id: "asc" } },
      terms: { orderBy: { id: "asc" } },
      primaryTerms: { orderBy: { id: "asc" } },
      placeTerms: { orderBy: { id: "asc" } },
      locations: { orderBy: { id: "asc" } },
      images: { orderBy: { id: "asc" } },
    },
  });

const ids = (rows: { id: number }[]) => rows.map((r) => r.id);

/** a source that has a value in every field the form can set */
const richSource = async (ownerId: number) => {
  const f = getFactories();
  const base = getBaseline();
  const [konzert, theater] = base.eventType.terms;
  const venueA = await f.location();
  const venueB = await f.location();
  const source = await f.event({
    ownerId,
    status: PublishStatus.PUBLISHED,
    title: { de: "Sommerfest", en: "Summer fest" },
    slug: { de: "sommerfest", en: "summer-fest" },
    description: { de: "<p>Draußen</p>", en: "<p>Outside</p>" },
    metaDesc: { de: "Meta de", en: "Meta en" },
    termIds: [konzert.id, theater.id],
    primaryTermIds: [konzert.id],
    locationIds: [venueA.id, venueB.id],
    heroImage: true,
    isFree: true,
    address: "Am Platz 1",
    organiser: "Verein e.V.",
    dates: [
      { day: "2030-06-10", begin: "19:00", end: "21:00" },
      { day: "2020-01-05", begin: "10:00", end: "12:00" },
      { day: "2030-06-01" },
    ],
  });
  const gallery = [
    await f.image({ ownerId, withFiles: true }),
    await f.image({ ownerId, withFiles: true }),
  ];
  const place = await f.taxonomy({
    name: "Institution",
    modules: ["event"],
    terms: ["Museum"],
  });
  await testDb().setting.update({
    where: { key: "taxMapping" },
    data: {
      value: {
        json: {
          eventType: String(base.eventType.taxonomyId),
          typeOfInstitution: String(place.id),
        },
      },
    },
  });
  await testDb().event.update({
    where: { id: source.id },
    data: {
      ticketFee: "5 Euro",
      fullAddress: FULL,
      directions: "<p>Hinterhof, links</p>",
      hasOwnPlace: true,
      lat: 52.5,
      lng: 13.4,
      socialMedia: { website: "https://example.org", instagram: "fest" },
      placeTerms: { connect: [{ id: place.terms[0].id }] },
      images: { connect: gallery.map((g) => ({ id: g.id })) },
    },
  });
  return { source, gallery, place };
};

describe("eventDuplicate", () => {
  it("copies every editable field of the source, links the same rows and starts as the caller's draft", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const { source } = await richSource(base.users.contributor.id);
    const before = await copyOf(source.id);

    const res = await api.gql<EventsData>(
      eventDuplicateMutationGQL,
      { id: source.id },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const copyId = expectData<EventsData>(res).eventDuplicate.id;
    expect(copyId).not.toBe(source.id);

    const copy = await copyOf(copyId);
    const original = await copyOf(source.id);

    // the source stays as it was
    expect(original).toEqual(before);

    expect(copy.title_de).toBe("Sommerfest - Duplikat");
    expect(copy.title_en).toBe("Summer fest - Copy");
    expect(copy.slug_de).toBe("sommerfest-duplikat");
    expect(copy.slug_en).toBe("summer-fest-copy");
    expect(copy.description_de).toBe(before.description_de);
    expect(copy.description_en).toBe(before.description_en);
    expect(copy.metaDesc_de).toBe("Meta de");
    expect(copy.metaDesc_en).toBe("Meta en");
    expect(copy.isFree).toBe(true);
    expect(copy.ticketFee).toBe("5 Euro");
    expect(copy.organiser).toBe("Verein e.V.");
    expect(copy.address).toBe("Am Platz 1");
    expect(copy.fullAddress).toEqual(FULL);
    expect(copy.directions).toBe("<p>Hinterhof, links</p>");
    expect(copy.hasOwnPlace).toBe(true);
    expect(copy.lat).toBe(52.5);
    expect(copy.lng).toBe(13.4);
    expect(copy.socialMedia).toEqual({
      website: "https://example.org",
      instagram: "fest",
    });
    expect(ids(copy.terms)).toEqual(ids(before.terms));
    expect(ids(copy.primaryTerms)).toEqual(ids(before.primaryTerms));
    expect(ids(copy.placeTerms)).toEqual(ids(before.placeTerms));
    expect(ids(copy.locations)).toEqual(ids(before.locations));
    expect(copy.heroImageId).toBe(before.heroImageId);
    expect(copy.heroImageId).not.toBeNull();
    expect(ids(copy.images)).toEqual(ids(before.images));
    expect(copy.images).toHaveLength(2);

    // every date, past ones included, as new rows
    const times = (dates: typeof copy.dates) =>
      dates.map((d) => [+d.date, +d.begin, +d.end]).sort((a, b) => a[0] - b[0]);
    expect(times(copy.dates)).toEqual(times(before.dates));
    expect(copy.dates).toHaveLength(3);
    expect(ids(copy.dates).some((id) => ids(before.dates).includes(id))).toBe(
      false
    );
    expect(copy.firstEventDate).toEqual(before.firstEventDate);
    expect(copy.lastEventDate).toEqual(before.lastEventDate);
    expect(copy.firstEventDate).not.toBeNull();

    expect(copy.status).toBe(PublishStatus.DRAFT);
    expect(copy.ownerId).toBe(base.users.contributor.id);
    expect(copy.isImported).toBe(false);
    expect(copy.importedEventHash).toBeNull();
    expect(copy.meta).toEqual({});
    expect(copy.fullText).toContain("Sommerfest - Duplikat");
  });

  it("keeps an empty title and an empty slug empty", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const source = await getFactories().event({
      ownerId: editor.user.id,
      title: { de: "Nur deutsch" },
      slug: { de: "nur-deutsch", en: "" },
    });
    await testDb().event.update({
      where: { id: source.id },
      data: { title_en: "", slug_en: "" },
    });

    const res = await api.gql<EventsData>(
      eventDuplicateMutationGQL,
      { id: source.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
    expect(copy.title_de).toBe("Nur deutsch - Duplikat");
    expect(copy.title_en).toBe("");
    expect(copy.slug_de).toBe("nur-deutsch-duplikat");
    expect(copy.slug_en).toBe("");
  });

  it("a source without dates gives a copy without dates", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const source = await getFactories().event({
      ownerId: editor.user.id,
      dates: [],
    });

    const res = await api.gql<EventsData>(
      eventDuplicateMutationGQL,
      { id: source.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
    expect(copy.dates).toEqual([]);
    expect(copy.firstEventDate).toBeNull();
    expect(copy.lastEventDate).toBeNull();
  });

  describe("roles", () => {
    it("a contributor copies an own event", async () => {
      const api = await startTestApi();
      const contributor = await api.loginAs("contributor");
      const source = await getFactories().event({
        ownerId: contributor.user.id,
        status: PublishStatus.PUBLISHED,
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: contributor }
      );
      expect(res.errors).toBeUndefined();
      expect(
        (await copyOf(expectData<EventsData>(res).eventDuplicate.id)).ownerId
      ).toBe(contributor.user.id);
    });

    it("a contributor cannot copy another one's published event: same answer as an update, nothing is written", async () => {
      const api = await startTestApi();
      const base = getBaseline();
      const contributor = await api.loginAs("contributor");
      const source = await getFactories().event({
        ownerId: base.users.editor.id,
        status: PublishStatus.PUBLISHED,
      });
      const count = await testDb().event.count();

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: contributor }
      );
      const update = await api.gql<EventsData>(
        `mutation u($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id } }`,
        {
          id: source.id,
          data: {
            title: { de: "x", en: "x" },
            slug: { de: "x", en: "x-en" },
            status: PublishStatus.DRAFT,
            isFree: false,
            ticketFee: "",
            organiser: "",
            owner: { connect: { id: contributor.user.id } },
          },
        },
        { as: contributor }
      );

      expect(res.data).toBeNull();
      expect(res.errors?.[0]?.extensions?.code).toBe(
        update.errors?.[0]?.extensions?.code
      );
      expect(res.errors?.[0]?.message).toBe(update.errors?.[0]?.message);
      expect(await testDb().event.count()).toBe(count);
    });

    it("an editor copies the event of anyone; the editor owns the copy", async () => {
      const api = await startTestApi();
      const base = getBaseline();
      const editor = await api.loginAs("editor");
      const source = await getFactories().event({
        ownerId: base.users.contributor.id,
        status: PublishStatus.FORREVIEW,
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect(copy.ownerId).toBe(editor.user.id);
      expect(copy.status).toBe(PublishStatus.DRAFT);
    });

    it("a missing id answers like an update of a missing id", async () => {
      const api = await startTestApi();
      const contributor = await api.loginAs("contributor");
      const editor = await api.loginAs("editor");

      for (const session of [contributor, editor]) {
        const res = await api.gql<EventsData>(
          eventDuplicateMutationGQL,
          { id: 999999 },
          { as: session }
        );
        const update = await api.gql<EventsData>(
          `mutation u($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id } }`,
          {
            id: 999999,
            data: {
              title: { de: "x", en: "x" },
              slug: { de: "x", en: "x-en" },
              status: PublishStatus.DRAFT,
              isFree: false,
              ticketFee: "",
              organiser: "",
              owner: { connect: { id: session.user.id } },
            },
          },
          { as: session }
        );
        expect(res.errors?.[0]?.extensions?.code).toBe(
          update.errors?.[0]?.extensions?.code
        );
        expect(res.errors?.[0]?.message).toBe(update.errors?.[0]?.message);
      }
    });

    it("an anonymous caller and a user without the contributor role are refused", async () => {
      const api = await startTestApi();
      const base = getBaseline();
      const source = await getFactories().event({
        ownerId: base.users.editor.id,
        status: PublishStatus.PUBLISHED,
      });
      const count = await testDb().event.count();

      const anonymous = await api.gql<EventsData>(eventDuplicateMutationGQL, {
        id: source.id,
      });
      expect(anonymous.data).toBeNull();
      expect(anonymous.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

      const user = await api.loginAs("user");
      const refused = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: user }
      );
      expect(refused.data).toBeNull();
      expect(refused.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
      expect(await testDb().event.count()).toBe(count);
    });
  });

  describe("slugs", () => {
    it("a second and a third copy count up in both languages", async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const source = await getFactories().event({
        ownerId: editor.user.id,
        slug: { de: "fest", en: "fest-en" },
      });

      const slugs: string[][] = [];
      for (let i = 0; i < 3; i += 1) {
        const res = await api.gql<EventsData>(
          eventDuplicateMutationGQL,
          { id: source.id },
          { as: editor }
        );
        expect(res.errors).toBeUndefined();
        const copy = await copyOf(
          expectData<EventsData>(res).eventDuplicate.id
        );
        slugs.push([copy.slug_de, copy.slug_en]);
      }

      expect(slugs).toEqual([
        ["fest-duplikat", "fest-en-copy"],
        ["fest-duplikat-2", "fest-en-copy-2"],
        ["fest-duplikat-3", "fest-en-copy-3"],
      ]);
    });

    it("skips a number whose slug another record holds in either language", async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const f = getFactories();
      const source = await f.event({
        ownerId: editor.user.id,
        slug: { de: "fest", en: "fest-en" },
      });
      // the German copy slug of the first number is free, the English one is taken (by a German slug)
      await f.event({
        ownerId: editor.user.id,
        slug: { de: "fest-en-copy", en: "other-en" },
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect([copy.slug_de, copy.slug_en]).toEqual([
        "fest-duplikat-2",
        "fest-en-copy-2",
      ]);
    });

    it("a copy of a copy starts again from the original's slug and takes the next free number", async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const source = await getFactories().event({
        ownerId: editor.user.id,
        slug: { de: "fest", en: "fest-en" },
      });
      const first = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );
      const second = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: expectData<EventsData>(first).eventDuplicate.id },
        { as: editor }
      );
      expect(second.errors).toBeUndefined();
      const copy = await copyOf(
        expectData<EventsData>(second).eventDuplicate.id
      );
      expect([copy.slug_de, copy.slug_en]).toEqual([
        "fest-duplikat-2",
        "fest-en-copy-2",
      ]);
    });
  });

  describe("slug of a source that only looks like a copy", () => {
    it("a slug that ends like a copy's slug is the base as it is when the title is no copy's", async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const source = await getFactories().event({
        ownerId: editor.user.id,
        title: { de: "Workshop", en: "Workshop" },
        slug: { de: "workshop-duplikat-2024", en: "workshop-copy-2024" },
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect([copy.slug_de, copy.slug_en]).toEqual([
        "workshop-duplikat-2024-duplikat",
        "workshop-copy-2024-copy",
      ]);
    });
  });

  describe("images", () => {
    it("a contributor's copy shares the hero image and the gallery rows, which stay with the source", async () => {
      const api = await startTestApi();
      const contributor = await api.loginAs("contributor");
      const { source, gallery } = await richSource(contributor.user.id);
      const hero = (await copyOf(source.id)).heroImageId;

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: contributor }
      );
      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect(copy.heroImageId).toBe(hero);
      expect(ids(copy.images)).toEqual(gallery.map((g) => g.id).sort());
      expect(await testDb().image.count()).toBe(3);
    });

    it("a source with twelve gallery images gives a copy with the first ten in gallery order; the source keeps all twelve", async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      // the order numbers do not follow the ids, and two images share a number
      const numbers = [7, 3, 11, 0, 5, 9, 1, 10, 2, 8, 4, 4];
      const source = await getFactories().event({
        images: numbers.map((orderNumber) => ({ orderNumber })),
      });
      const inGalleryOrder = source.images
        .map((image, index) => ({ id: image.id, number: numbers[index] }))
        .sort((a, b) => a.number - b.number || a.id - b.id)
        .map((image) => image.id);

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );

      expect(res.errors).toBeUndefined();
      const copyId = expectData<EventsData>(res).eventDuplicate.id;
      const read = await api.gql<EventsData>(
        "query ($id: Int!) { event(id: $id) { images { id } } }",
        { id: copyId },
        { as: editor }
      );
      expect(
        expectData<EventsData>(read).event.images?.map((image) => image?.id)
      ).toEqual(inGalleryOrder.slice(0, 10));
      expect((await copyOf(source.id)).images).toHaveLength(12);
    });

    it("a contributor's own event with another user's hero image: the copy is made without a hero image", async () => {
      const api = await startTestApi();
      const base = getBaseline();
      const contributor = await api.loginAs("contributor");
      const foreign = await getFactories().image({
        ownerId: base.users.editor.id,
        withFiles: true,
      });
      const source = await getFactories().event({
        ownerId: contributor.user.id,
      });
      await testDb().event.update({
        where: { id: source.id },
        data: { heroImageId: foreign.id },
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: contributor }
      );

      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect(copy.heroImageId).toBeNull();
      expect((await copyOf(source.id)).heroImageId).toBe(foreign.id);
    });

    it("a gallery image of another user is left out of the copy, the caller's own images stay linked", async () => {
      const api = await startTestApi();
      const base = getBaseline();
      const contributor = await api.loginAs("contributor");
      const f = getFactories();
      const ownHero = await f.image({
        ownerId: contributor.user.id,
        withFiles: true,
      });
      const own = await f.image({
        ownerId: contributor.user.id,
        withFiles: true,
      });
      const foreign = await f.image({
        ownerId: base.users.editor.id,
        withFiles: true,
      });
      const source = await f.event({ ownerId: contributor.user.id });
      await testDb().event.update({
        where: { id: source.id },
        data: {
          heroImageId: ownHero.id,
          images: { connect: [{ id: own.id }, { id: foreign.id }] },
        },
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: contributor }
      );

      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect(copy.heroImageId).toBe(ownHero.id);
      expect(ids(copy.images)).toEqual([own.id]);
      expect(ids((await copyOf(source.id)).images)).toEqual(
        [own.id, foreign.id].sort((x, y) => x - y)
      );
    });

    it("a venue the caller may not read is left out of the copy, a published one stays", async () => {
      const api = await startTestApi();
      const base = getBaseline();
      const contributor = await api.loginAs("contributor");
      const f = getFactories();
      const hidden = await f.location({
        ownerId: base.users.editor.id,
        status: PublishStatus.DRAFT,
      });
      const open = await f.location({
        ownerId: base.users.editor.id,
        status: PublishStatus.PUBLISHED,
      });
      const source = await f.event({
        ownerId: contributor.user.id,
        locationIds: [open.id],
      });
      await testDb().event.update({
        where: { id: source.id },
        data: { locations: { connect: [{ id: hidden.id }] } },
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: contributor }
      );

      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect(ids(copy.locations)).toEqual([open.id]);
    });

    it("an editor's copy keeps the images and venues of other users", async () => {
      const api = await startTestApi();
      const base = getBaseline();
      const editor = await api.loginAs("editor");
      const f = getFactories();
      const foreign = await f.image({
        ownerId: base.users.contributor.id,
        withFiles: true,
      });
      const hidden = await f.location({
        ownerId: base.users.contributor.id,
        status: PublishStatus.DRAFT,
      });
      const source = await f.event({ ownerId: base.users.contributor.id });
      await testDb().event.update({
        where: { id: source.id },
        data: {
          heroImageId: foreign.id,
          images: { connect: [{ id: foreign.id }] },
          locations: { connect: [{ id: hidden.id }] },
        },
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );

      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect(copy.heroImageId).toBe(foreign.id);
      expect(ids(copy.images)).toEqual([foreign.id]);
      expect(ids(copy.locations)).toEqual([hidden.id]);
    });
  });

  describe("imported source", () => {
    it("the copy is not imported, carries no hash and no meta, and the berlin.de sync does not pick it", async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const source = await getFactories().event({
        ownerId: editor.user.id,
        isImported: true,
        importedEventHash: "hash-abc",
        meta: { lastUpdate: "2030-01-01T00:00:00.000Z", website: "x" },
      });

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
      const copy = await copyOf(expectData<EventsData>(res).eventDuplicate.id);
      expect(copy.isImported).toBe(false);
      expect(copy.importedEventHash).toBeNull();
      expect(copy.meta).toEqual({});

      // the two queries the sync (scripts/import.berlin.de.calendar.ts) matches events with
      const byHash = await testDb().event.findMany({
        where: { importedEventHash: "hash-abc" },
      });
      expect(ids(byHash)).toEqual([source.id]);

      const sweptAway = await testDb().event.findMany({
        where: {
          isImported: true,
          importedEventHash: { not: { in: ["some-other-hash"] } },
        },
      });
      expect(ids(sweptAway)).toEqual([source.id]);
    });
  });

  describe("transaction", () => {
    it("a failure after the insert leaves no half-made copy", async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const { source } = await richSource(editor.user.id);
      const before = {
        events: await testDb().event.count(),
        dates: await testDb().eventDate.count(),
      };
      const fail = failCall(
        await apiModule<typeof import("../../../src/dao/event")>("dao/event"),
        "daoEventLinkGallery",
        { error: new Error("boom") }
      );

      const res = await api.gql<EventsData>(
        eventDuplicateMutationGQL,
        { id: source.id },
        { as: editor }
      );

      expect(fail.calls).toBe(1);
      expect(res.data).toBeNull();
      expect(res.errors).toBeDefined();
      expect(await testDb().event.count()).toBe(before.events);
      expect(await testDb().eventDate.count()).toBe(before.dates);
      expect(
        await testDb().event.count({
          where: { slug_de: "sommerfest-duplikat" },
        })
      ).toBe(0);
    });
  });
});
