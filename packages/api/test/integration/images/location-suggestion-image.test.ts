/**
 * Public location `suggestion` and its hero image.
 *
 * Intended behaviour (plan round two §4.1): a public suggestion cannot change an existing image
 * that it did not create.
 *
 * The location suggestion geocodes the address. `apps/api/culturemap.js` selects a real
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
    config: { ...geocoderConfig(nominatim, here, komoot), geoCodingProvider: { autocomplete: "nominatim", import: "nominatim" } },
  });
});

const suggestion = (heroImage: unknown) => ({
  title: { de: "Hofgalerie", en: "Courtyard gallery" },
  slug: { de: "hofgalerie", en: "courtyard-gallery" },
  description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
  meta: {},
  address: { co: "", street1: "Unter den Linden", street2: "", houseNumber: "1", postCode: "10117", city: "Berlin" },
  heroImage,
});

describe("location suggestion hero image", () => {
  it("[BUG] S11 an anonymous location suggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)", async () => {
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
    const owner = await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const { id } = await f.image({ ownerId: owner.id, type: "suggestion", status: ImageStatus.UPLOADED });

    const res = await api.gql(LOCATION_SUGGESTION, { data: suggestion({ connect: { id }, update: { alt_de: "Hof" } }) });

    expect(res.errors).toBeUndefined();
    const location = await testDb().location.findFirst();
    expect(location).toMatchObject({ status: PublishStatus.SUGGESTION, ownerId: owner.id, heroImageId: id });
    expect(await testDb().image.findUnique({ where: { id } })).toMatchObject({ alt_de: "Hof", type: "image" });
  });
});
