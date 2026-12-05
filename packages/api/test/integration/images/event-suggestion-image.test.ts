/**
 * Public `eventSuggestion` and its hero image.
 *
 * Intended behaviour (plan round two §4.1): a public suggestion cannot change an existing image
 * that it did not create. The image a suggester uploaded through `/suggestionImage` (type
 * "suggestion") is still taken over: alt text and credits are written and its type becomes
 * "image".
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import { failCall, holdCall, apiModule } from "../../support/interleave";
import { fixtureImages } from "../../support/images";
import { upload } from "../../support/uploads";
import { suggestionClaimKey } from "../../support/suggestion-claim";
import { berlin } from "../../support/time";
import { EVENT_SUGGESTION } from "./documents";
import { expectFound } from "../../support/graphql-result";

const suggestion = (heroImage: unknown) => {
  const [konzert] = getBaseline().eventType.terms;
  return {
    title: { de: "Hofkonzert", en: "Courtyard concert" },
    slug: { de: "hofkonzert", en: "courtyard-concert" },
    description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
    fullAddress: {
      street1: "Hof",
      houseNumber: "1",
      postCode: "10999",
      city: "Berlin",
    },
    organiser: "Nachbarschaft",
    isFree: true,
    ticketFee: "",
    meta: {},
    terms: { connect: [{ id: konzert.id }] },
    dates: {
      create: [
        {
          date: berlin("2030-07-01 00:00").toISOString(),
          begin: berlin("2030-07-01 17:00").toISOString(),
          end: berlin("2030-07-01 19:00").toISOString(),
        },
      ],
    },
    heroImage,
  };
};

describe("eventSuggestion hero image", () => {
  it("an anonymous eventSuggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const { editor } = getBaseline().users;
    const image = await f.image({ ownerId: editor.id });
    const { id } = image;
    const before = expectFound(
      await testDb().image.findUnique({ where: { id } }),
      "before"
    );

    await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id, claimKey: await suggestionClaimKey(image) },
        update: {
          alt_de: "overwritten by a suggestion",
          status: ImageStatus.DELETED,
          meta: { ...(before.meta as object), originalFilePath: "/etc/hosts" },
        },
      }),
    });

    const after = await testDb().image.findUnique({ where: { id } });
    expect(after).toMatchObject({
      alt_de: before.alt_de,
      status: before.status,
      ownerId: before.ownerId,
      type: before.type,
    });
    expect(after?.meta).toEqual(before.meta);
  });

  it("an anonymous eventSuggestion takes over its own suggestion image: alt text written, type becomes image", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id } = image;

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id, claimKey: await suggestionClaimKey(image) },
        update: { alt_de: "Hof im Sommer", credits_de: "Nachbarschaft" },
      }),
    });

    expect(res.errors).toBeUndefined();
    const event = await testDb().event.findFirst();
    expect(event?.heroImageId).toBe(id);
    expect(await testDb().image.findUnique({ where: { id } })).toMatchObject({
      alt_de: "Hof im Sommer",
      credits_de: "Nachbarschaft",
      type: "image",
    });
  });
});

describe("eventSuggestion hero image: what a suggestion may name", () => {
  it("an anonymous eventSuggestion cannot attach an editor's existing image even without changing it: rejected, no event stored", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const image = await f.image({ ownerId: getBaseline().users.editor.id });
    const { id } = image;

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id, claimKey: await suggestionClaimKey(image) },
      }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid heroImage input");
    expect(await testDb().event.count()).toBe(0);
  });

  it("an anonymous eventSuggestion cannot write status, meta or owner of its own suggestion image: rejected, image unchanged, no event stored", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id } = image;
    const before = await testDb().image.findUnique({ where: { id } });

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id, claimKey: await suggestionClaimKey(image) },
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
    expect(await testDb().event.count()).toBe(0);
  });

  it("an anonymous eventSuggestion with the shapes of the public form (hero image with crop position, texts in both languages, terms and dates) is stored", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id } = image;

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id, claimKey: await suggestionClaimKey(image) },
        update: {
          cropPosition: 0,
          alt_de: "Hof",
          alt_en: "Hof",
          credits_de: "Foto",
          credits_en: "Foto",
        },
      }),
    });

    expect(res.errors).toBeUndefined();
    const event = await testDb().event.findFirstOrThrow({
      include: { dates: true, terms: true },
    });
    expect([event.heroImageId, event.dates.length, event.terms.length]).toEqual(
      [id, 1, 1]
    );
    expect(await testDb().image.findUnique({ where: { id } })).toMatchObject({
      alt_en: "Hof",
      credits_en: "Foto",
      type: "image",
    });
  });

  it("an anonymous eventSuggestion cannot take over the pending suggestion image of another visitor that it only knows by id", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    // another visitor uploaded this image through /suggestionImage a moment ago and has not sent the suggestion yet
    const { id } = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
      alt: { de: "Vom anderen Besucher", en: "From the other visitor" },
    });

    const res = await api.gql(EVENT_SUGGESTION, {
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
    expect(await testDb().event.count()).toBe(0);
  });

  it("an anonymous eventSuggestion takes over an image it uploaded through /suggestionImage with the key of the upload answer", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const img = await fixtureImages();
    const uploaded = await upload(api, "/suggestionImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
    });
    const { id, claimKey } = uploaded.json<{ id: number; claimKey: string }>();

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id, claimKey },
        update: { alt_de: "Hof im Sommer" },
      }),
    });

    expect(res.errors).toBeUndefined();
    expect((await testDb().event.findFirst())?.heroImageId).toBe(id);
    expect(await testDb().image.findUnique({ where: { id } })).toMatchObject({
      alt_de: "Hof im Sommer",
      type: "image",
    });
  });

  it("an anonymous eventSuggestion that names a suggestion image with its id and its nanoid as key is refused: no event stored, image unchanged", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const before = await testDb().image.findUnique({ where: { id: image.id } });

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id: image.id, claimKey: image.nanoid },
        update: { alt_de: "Übernommen" },
      }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid heroImage input");
    expect(await testDb().event.count()).toBe(0);
    expect(
      await testDb().image.findUnique({ where: { id: image.id } })
    ).toEqual(before);
  });

  it("an anonymous eventSuggestion that names a suggestion image with the key of another suggestion image is refused: no event stored, both images unchanged", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const mine = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const other = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const before = await testDb().image.findMany({ orderBy: { id: "asc" } });

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id: other.id, claimKey: await suggestionClaimKey(mine) },
        update: { alt_de: "Übernommen" },
      }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(await testDb().event.count()).toBe(0);
    expect(await testDb().image.findMany({ orderBy: { id: "asc" } })).toEqual(
      before
    );
  });

  it("two simultaneous eventSuggestions with the right key for one image store exactly one event", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const hero = {
      connect: { id: image.id, claimKey: await suggestionClaimKey(image) },
      update: { alt_de: "Hof" },
    };
    // different titles and slugs: only the claim can refuse one of them
    const named = (heroImage: unknown, name: string) => ({
      ...suggestion(heroImage),
      title: { de: `Titel ${name}`, en: `Title ${name}` },
      slug: { de: `titel-${name}`, en: `title-${name}` },
    });
    const claimKeys = await apiModule<
      typeof import("../../../src/utils/imageClaimKey")
    >("utils/imageClaimKey");
    // held after the claim has read the image and before it writes
    const hold = holdCall(claimKeys, "imageClaimKeyMatches");

    // the first suggestion stops after it read the image and before it writes; the second one runs through
    const first = api.gql(EVENT_SUGGESTION, { data: named(hero, "first") });
    await hold.reached;
    const second = await api.gql(EVENT_SUGGESTION, {
      data: named(hero, "second"),
    });
    hold.release();
    const firstAnswer = await first;

    expect(second.errors).toBeUndefined();
    expect(firstAnswer.errors?.[0]?.message).toBe("Invalid heroImage input");
    expect(await testDb().event.count()).toBe(1);
  });

  it("an eventSuggestion that fails after it claimed the image stores no event and leaves the image a suggestion image", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
      alt: { de: "Hochgeladen", en: "Uploaded" },
    });
    const before = await testDb().image.findUnique({ where: { id: image.id } });
    const eventDao =
      await apiModule<typeof import("../../../src/dao/event")>("dao/event");
    failCall(eventDao.daoEvent, "create");

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        connect: { id: image.id, claimKey: await suggestionClaimKey(image) },
        update: { alt_de: "Übernommen" },
      }),
    });

    expect(res.errors).toBeDefined();
    expect(await testDb().event.count()).toBe(0);
    expect(
      await testDb().image.findUnique({ where: { id: image.id } })
    ).toEqual(before);
  });
});

describe("eventSuggestion dates", () => {
  it("an anonymous eventSuggestion with a date that ends before it begins is rejected, no event stored", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const { heroImage: _none, ...data } = suggestion(undefined);

    const res = await api.gql(EVENT_SUGGESTION, {
      data: {
        ...data,
        dates: {
          create: [
            {
              date: berlin("2030-07-01 00:00").toISOString(),
              begin: berlin("2030-07-01 19:00").toISOString(),
              end: berlin("2030-07-01 17:00").toISOString(),
            },
          ],
        },
      },
    });

    expect(res.errors?.[0]).toBeDefined();
    expect(await testDb().event.count()).toBe(0);
  });

  it("a refused date leaves the suggestion image it names unclaimed", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
      alt: { de: "Hochgeladen", en: "Uploaded" },
    });
    const { id } = image;
    const before = await testDb().image.findUnique({ where: { id } });

    const res = await api.gql(EVENT_SUGGESTION, {
      data: {
        ...suggestion({
          connect: { id, claimKey: await suggestionClaimKey(image) },
          update: { alt_de: "Übernommen" },
        }),
        dates: {
          create: [
            {
              date: berlin("2030-07-01 00:00").toISOString(),
              begin: berlin("2030-07-01 19:00").toISOString(),
              end: berlin("2030-07-01 17:00").toISOString(),
            },
          ],
        },
      },
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(await testDb().event.count()).toBe(0);
    expect(await testDb().image.findUnique({ where: { id } })).toEqual(before);
  });
});
