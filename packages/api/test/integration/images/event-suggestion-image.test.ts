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
import { berlin } from "../../support/time";
import { EVENT_SUGGESTION } from "./documents";

const suggestion = (heroImage: unknown) => {
  const [konzert] = getBaseline().eventType.terms;
  return {
    title: { de: "Hofkonzert", en: "Courtyard concert" },
    slug: { de: "hofkonzert", en: "courtyard-concert" },
    description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
    address: "Hof 1",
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
  it("[BUG] S11 an anonymous eventSuggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const { editor } = getBaseline().users;
    const { id } = await f.image({ ownerId: editor.id });
    const before = await testDb().image.findUnique({ where: { id } });

    await api.gql(EVENT_SUGGESTION, {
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

  it("an anonymous eventSuggestion takes over its own suggestion image: alt text written, type becomes image", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const { id } = await f.image({ ownerId: owner.id, type: "suggestion", status: ImageStatus.UPLOADED });

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({ connect: { id }, update: { alt_de: "Hof im Sommer", credits_de: "Nachbarschaft" } }),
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
