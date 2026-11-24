/**
 * Public location `suggestion` and its hero image.
 *
 * Intended behaviour (plan round two §4.1): a public suggestion cannot change an existing image
 * that it did not create.
 *
 * The location suggestion geocodes the address. `packages/api/test/fixtures/site-config/culturemap.js` selects a real
 * provider, so the file's first (and only) API instance points every provider at a loopback
 * geocoder stub.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { startTestApi, type TestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { geocoderConfig, startGeocoderStub } from "../../support/geocoder";
import { LOCATION_SUGGESTION } from "./documents";

let api: TestApi;

beforeAll(async () => {
  const nominatim = await startGeocoderStub("nominatim");
  const here = await startGeocoderStub("here");
  const komoot = await startGeocoderStub("komoot");
  api = await startTestApi({
    config: {
      ...geocoderConfig(nominatim, here, komoot),
      geoCodingProvider: { autocomplete: "nominatim", import: "nominatim" },
    },
  });
});

const suggestion = (heroImage: unknown) => ({
  title: { de: "Hofgalerie", en: "Courtyard gallery" },
  slug: { de: "hofgalerie", en: "courtyard-gallery" },
  description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
  meta: {},
  address: {
    co: "",
    street1: "Unter den Linden",
    street2: "",
    houseNumber: "1",
    postCode: "10117",
    city: "Berlin",
  },
  heroImage,
});

describe("location suggestion hero image", () => {
  it("an anonymous location suggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)", async () => {
    const f = getFactories();
    await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const { editor } = getBaseline().users;
    const { id } = await f.image({ ownerId: editor.id });
    const before = await testDb().image.findUnique({ where: { id } });

    await api.gql(LOCATION_SUGGESTION, {
      data: suggestion({
        connect: { id },
        update: {
          alt_de: "overwritten by a suggestion",
          status: ImageStatus.DELETED,
          meta: { ...(before!.meta as object), originalFilePath: "/etc/hosts" },
        },
      }),
    });

    const after = await testDb().image.findUnique({ where: { id } });
    expect(after).toMatchObject({
      alt_de: before!.alt_de,
      status: before!.status,
      ownerId: before!.ownerId,
      type: before!.type,
    });
    expect(after?.meta).toEqual(before!.meta);
  });

  it("an anonymous location suggestion is stored as SUGGESTION with its own suggestion image as hero image", async () => {
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const { id } = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });

    const res = await api.gql(LOCATION_SUGGESTION, {
      data: suggestion({ connect: { id }, update: { alt_de: "Hof" } }),
    });

    expect(res.errors).toBeUndefined();
    const location = await testDb().location.findFirst();
    expect(location).toMatchObject({
      status: PublishStatus.SUGGESTION,
      ownerId: owner.id,
      heroImageId: id,
    });
    expect(await testDb().image.findUnique({ where: { id } })).toMatchObject({
      alt_de: "Hof",
      type: "image",
    });
  });
});

describe("location suggestion hero image: what a suggestion may name", () => {
  it("an anonymous location suggestion cannot attach an editor's existing image even without changing it: rejected, no location stored", async () => {
    const f = getFactories();
    await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const { id } = await f.image({ ownerId: getBaseline().users.editor.id });

    const res = await api.gql(LOCATION_SUGGESTION, {
      data: suggestion({ connect: { id } }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid heroImage input");
    expect(await testDb().location.count()).toBe(0);
  });

  it("an anonymous location suggestion cannot write status, meta or owner of its own suggestion image: rejected, image unchanged, no location stored", async () => {
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const { id } = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const before = await testDb().image.findUnique({ where: { id } });

    const res = await api.gql(LOCATION_SUGGESTION, {
      data: suggestion({
        connect: { id },
        update: {
          alt_de: "Hof",
          status: ImageStatus.DELETED,
          meta: { originalFilePath: "/etc/hosts" },
          ownerId: getBaseline().users.administrator.id,
        },
      }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(await testDb().image.findUnique({ where: { id } })).toEqual(before);
    expect(await testDb().location.count()).toBe(0);
  });

  it("an anonymous location suggestion with the shapes of the public form (hero image with crop position, texts in both languages, terms) is stored", async () => {
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const { id } = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const [konzert] = getBaseline().eventType.terms;

    const res = await api.gql(LOCATION_SUGGESTION, {
      data: {
        ...suggestion({
          connect: { id },
          update: {
            cropPosition: 0,
            alt_de: "Hof",
            alt_en: "Hof",
            credits_de: "Foto",
            credits_en: "Foto",
          },
        }),
        terms: { connect: [{ id: konzert.id }] },
      },
    });

    expect(res.errors).toBeUndefined();
    const location = await testDb().location.findFirstOrThrow({
      include: { terms: true },
    });
    expect([location.heroImageId, location.terms.length]).toEqual([id, 1]);
    expect(await testDb().image.findUnique({ where: { id } })).toMatchObject({
      alt_en: "Hof",
      credits_en: "Foto",
      type: "image",
    });
  });

  it("[BUG] KB-13301 an anonymous location suggestion cannot take over the pending suggestion image of another visitor that it only knows by id", async () => {
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const { id } = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
      alt: { de: "Vom anderen Besucher", en: "From the other visitor" },
    });

    const res = await api.gql(LOCATION_SUGGESTION, {
      data: suggestion({
        connect: { id },
        update: { alt_de: "Übernommen", credits_de: "Fremd" },
      }),
    });

    expect(res.errors).toBeDefined();
    expect(await testDb().image.findUnique({ where: { id } })).toMatchObject({
      alt_de: "Vom anderen Besucher",
      type: "suggestion",
    });
    expect(await testDb().location.count()).toBe(0);
  });
});
