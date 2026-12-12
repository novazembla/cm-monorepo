/**
 * WP1 – single `event` query (test plan Appendix A, E12–E15; 02 §3.3 "`event` details").
 */
import { expectData, expectFound } from "../../support/graphql-result";
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  EVENT_BY_SLUG_QUERY,
  EVENT_NO_ARGS_QUERY,
  EVENT_UPDATE_SCREEN_QUERY,
} from "./documents";
import { idsOf } from "./helpers";

describe("event(id) for the Update screen", () => {
  it("E12 editor loads all fields, relations, adminUsers and moduleTaxonomies with the Update.tsx query", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const [konzert, theater] = base.eventType.terms;
    const loc = (await f.location({ title: "Galerie" })).id;
    const ev = await f.event({
      title: { de: "Jazz im Park", en: "Jazz in the park" },
      slug: { de: "jazz-im-park", en: "jazz-in-the-park" },
      description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
      metaDesc: { de: "Meta DE", en: "Meta EN" },
      status: PublishStatus.FORREVIEW,
      ownerId: base.users.contributor.id,
      dates: [
        { day: "2030-05-02", begin: "19:00", end: "22:00" },
        { day: "2030-05-01", begin: "10:00", end: "12:00" },
      ],
      termIds: [konzert.id, theater.id],
      primaryTermIds: [theater.id],
      locationIds: [loc],
      heroImage: true,
      isFree: true,
      address: "Parkweg 1",
      organiser: "Kulturverein",
      meta: { source: "test" },
    });

    const editor = await api.loginAs("editor");
    const res = await api.gql<EventsData>(
      EVENT_UPDATE_SCREEN_QUERY,
      { id: ev.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const e = expectData<EventsData>(res).event;
    expect(e).toMatchObject({
      id: ev.id,
      title: { de: "Jazz im Park", en: "Jazz in the park" },
      slug: { de: "jazz-im-park", en: "jazz-in-the-park" },
      description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
      metaDesc: { de: "Meta DE", en: "Meta EN" },
      status: PublishStatus.FORREVIEW,
      address: "Parkweg 1",
      organiser: "Kulturverein",
      isFree: true,
      ticketFee: "",
      isImported: false,
      meta: { source: "test" },
      ownerId: base.users.contributor.id,
    });
    expect(idsOf(e?.terms)).toEqual([konzert.id, theater.id]);
    expect(idsOf(e?.primaryTerms)).toEqual([theater.id]);
    expect(e?.dates).toHaveLength(2);
    expect(new Date(expectFound(e.dates[0]).date).getTime()).toBeLessThan(
      new Date(expectFound(e.dates[1]).date).getTime()
    );
    expect(e?.dates?.[0]).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        date: expect.any(String),
        begin: expect.any(String),
        end: expect.any(String),
      })
    );
    expect(e?.locations).toEqual([
      { id: loc, title: { de: "Galerie", en: "Galerie" } },
    ]);
    expect(e?.heroImage).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        status: expect.any(Number),
        cropPosition: 0,
        alt: { de: "", en: "" },
        credits: { de: "", en: "" },
      })
    );

    expect(res.data?.adminUsers).toEqual([
      {
        id: base.users.administrator.id,
        firstName: "Administrator",
        lastName: "Test",
      },
      {
        id: base.users.contributor.id,
        firstName: "Contributor",
        lastName: "Test",
      },
      { id: base.users.editor.id, firstName: "Editor", lastName: "Test" },
    ]);
    expect(res.data?.moduleTaxonomies).toHaveLength(1);
    expect(res.data?.moduleTaxonomies?.[0]).toMatchObject({
      id: base.eventType.taxonomyId,
      isRequired: false,
    });
    expect(idsOf(res.data?.moduleTaxonomies?.[0]?.terms)).toEqual(
      base.eventType.terms.map((t) => t.id)
    );
  });
});

describe("event(id): the gallery", () => {
  const GALLERY_QUERY = /* GraphQL */ `
    query event($id: Int!) {
      event(id: $id) {
        images { id status alt credits meta }
      }
    }
  `;

  it("answers the gallery images in gallery order: by order number, equal numbers by id", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      images: [
        { orderNumber: 2 },
        { orderNumber: 0, alt: { de: "Erstes", en: "First" } },
        { orderNumber: 2 },
        { orderNumber: 1, credits: { de: "Foto", en: "Photo" } },
      ],
    });
    const [a, b, c, d] = ev.images.map((i) => i.id);

    const editor = await api.loginAs("editor");
    const res = await api.gql<EventsData>(
      GALLERY_QUERY,
      { id: ev.id },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const images = expectData<EventsData>(res).event?.images ?? [];
    expect(images.map((i) => i?.id)).toEqual([b, d, a, c]);
    expect(images[0]).toMatchObject({
      status: 4,
      alt: { de: "Erstes", en: "First" },
    });
    expect(images[1]?.credits).toEqual({ de: "Foto", en: "Photo" });
  });

  it("the public reads the gallery of a published event, and an event without a gallery answers an empty list", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const withGallery = await f.event({ images: 2 });
    const without = await f.event();

    const read = async (id: number) =>
      expectData<EventsData>(await api.gql<EventsData>(GALLERY_QUERY, { id }))
        .event?.images;

    expect(await read(withGallery.id)).toHaveLength(2);
    expect(await read(without.id)).toEqual([]);
  });
});

describe("event(slug) and event without arguments", () => {
  it("E13 anonymous finds a published event by slug (de and en); an unpublished one gives an error and data null", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const pub = await f.event({
      status: PublishStatus.PUBLISHED,
      slug: { de: "offen", en: "open" },
    });
    await f.event({
      status: PublishStatus.DRAFT,
      slug: { de: "entwurf", en: "draft" },
    });

    for (const slug of ["offen", "open"]) {
      const res = await api.gql<EventsData>(EVENT_BY_SLUG_QUERY, { slug });
      expect(res.errors).toBeUndefined();
      expect(res.data?.event?.id).toBe(pub.id);
    }

    const hidden = await api.gql<EventsData>(EVENT_BY_SLUG_QUERY, {
      slug: "entwurf",
    });
    expect(hidden.errors?.length).toBeGreaterThan(0);
    expect(hidden.data ?? null).toBeNull();
  });

  it("event without id or slug (anonymous) returns an error, not an arbitrary published event", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.event({
      status: PublishStatus.PUBLISHED,
      title: "Irgendein Event",
    });
    await f.event({ status: PublishStatus.PUBLISHED });

    const res = await api.gql<EventsData>(EVENT_NO_ARGS_QUERY);
    expect(res.data?.event ?? null).toBeNull();
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
  });

  it("E15 event without arguments (editor) returns a 404 error", async () => {
    const api = await startTestApi();
    await getFactories().event({ status: PublishStatus.PUBLISHED });
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      EVENT_NO_ARGS_QUERY,
      {},
      { as: editor }
    );
    expect(res.errors?.[0]?.message).toBe("Not found");
    expect(res.data ?? null).toBeNull();
  });
});
