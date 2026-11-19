/**
 * Internal data in anonymous public output: server paths in image meta, the contact email in
 * the settings, and the private suggestion data kept in an event's `meta`.
 *
 * The `Image.meta` resolver (safe keys only) and the `Location.meta` resolver (null for
 * anonymous callers) are the reference behaviour; they are pinned here as normal tests.
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";

const INTERNAL_IMAGE_META_KEYS = ["originalFilePath", "uploadFolder"];

const SUGGESTION_META = {
  isSuggestion: true,
  suggestionSubmittersName: "Erika Muster",
  suggestionSubmittersEmail: "erika.muster@private.test.local",
  suggestionSubmittersPhone: "+49 30 1234567",
  suggestionComments: "Please call me back",
};

describe("anonymous public output", () => {
  it("[BUG] S13 anonymous imageStatus does not return internal image meta (server paths)", async () => {
    const api = await startTestApi();
    const img = await getFactories().image();
    const stored = (await testDb().image.findUnique({ where: { id: img.id } }))?.meta as Record<string, string>;
    const res = await api.gql("query ($id: Int!) { imageStatus(id: $id) { id status meta } }", { id: img.id });
    // a fix may answer without meta or refuse anonymous callers; either way the internal values are absent
    const out = JSON.stringify(res.data ?? null);
    expect(INTERNAL_IMAGE_META_KEYS.filter((k) => out.includes(k) || out.includes(stored[k]))).toEqual([]);
  });

  it("an anonymous event's hero image returns only the safe image meta keys", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ status: PublishStatus.PUBLISHED, heroImage: true });
    await testDb().image.updateMany({ data: { meta: { availableSizes: {}, mimeType: "image/jpeg", size: 1, imageType: "normal", originalFilePath: "/srv/x.jpg", uploadFolder: "/img/2030/1" } } });
    const res = await api.gql("query ($id: Int!) { event(id: $id) { id heroImage { id meta } } }", { id: ev.id });
    const meta = res.data?.event?.heroImage?.meta ?? {};
    expect(meta).toHaveProperty("mimeType");
    expect(INTERNAL_IMAGE_META_KEYS.filter((k) => k in meta)).toEqual([]);
  });

  it("[BUG] KB-805 anonymous homepage highlights do not return internal image meta (server paths)", async () => {
    const api = await startTestApi();
    const img = await getFactories().image();
    const loc = await getFactories().location({ status: PublishStatus.PUBLISHED });
    await testDb().location.update({ where: { id: loc.id }, data: { heroImageId: img.id } });
    await testDb().setting.create({
      data: { scope: "homepage", key: "highlights", value: { json: [{ type: "location", id: loc.id, item: { id: loc.id } }] } },
    });
    const stored = (await testDb().image.findUnique({ where: { id: img.id } }))?.meta as Record<string, string>;
    const res = await api.gql("query { homepage { highlights } }");
    // a fix may answer without meta or with the safe keys only; either way the internal values are absent
    const out = JSON.stringify(res.data ?? null);
    expect(res.data?.homepage?.highlights?.[0]?.heroImage?.id).toBe(img.id); // the highlight and its hero image are served
    expect(INTERNAL_IMAGE_META_KEYS.filter((k) => out.includes(k) || out.includes(stored[k]))).toEqual([]);
  });

  it("[BUG] S13 anonymous settings(scope) does not return the contact email", async () => {
    const api = await startTestApi();
    await testDb().setting.create({ data: { scope: "settings", key: "contactEmail", value: { json: "office@private.test.local" } } });
    await testDb().setting.create({ data: { scope: "settings", key: "quickSearchInfo", value: { json: { de: "Suche", en: "Search" } } } });
    const res = await api.gql('query { settings(scope: "settings") { key value } }');
    // a fix may filter the key or refuse anonymous callers; either way the address is absent
    const keys = (res.data?.settings ?? []).map((s: { key: string }) => s.key);
    expect(keys).not.toContain("contactEmail");
    expect(JSON.stringify(res.data ?? null)).not.toContain("office@private.test.local");
  });

  it("the administrator still reads the contact email in settings(scope)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    await testDb().setting.create({ data: { scope: "settings", key: "contactEmail", value: { json: "office@private.test.local" } } });
    const res = await api.gql('query { settings(scope: "settings") { key value } }', {}, { as: admin });
    expect((res.data?.settings ?? []).map((s: { key: string }) => s.key)).toContain("contactEmail");
  });

  it("[BUG] KB-101 anonymous events do not return the suggestion submitter's name, email and phone from meta", async () => {
    const api = await startTestApi();
    await getFactories().event({ status: PublishStatus.PUBLISHED, meta: SUGGESTION_META });
    const res = await api.gql("query { events { events { id meta } } }");
    expect(res.data?.events?.events).toHaveLength(1);
    const out = JSON.stringify(res.data ?? null);
    expect(out).not.toContain(SUGGESTION_META.suggestionSubmittersEmail);
    expect(out).not.toContain(SUGGESTION_META.suggestionSubmittersPhone);
    expect(out).not.toContain(SUGGESTION_META.suggestionSubmittersName);
  });

  it("[BUG] KB-101 anonymous event(id) does not return the suggestion submitter's name, email and phone from meta", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ status: PublishStatus.PUBLISHED, meta: SUGGESTION_META });
    const res = await api.gql("query ($id: Int!) { event(id: $id) { id meta } }", { id: ev.id });
    expect(res.data?.event?.id).toBe(ev.id);
    const out = JSON.stringify(res.data ?? null);
    expect(out).not.toContain(SUGGESTION_META.suggestionSubmittersEmail);
    expect(out).not.toContain(SUGGESTION_META.suggestionSubmittersPhone);
    expect(out).not.toContain(SUGGESTION_META.suggestionSubmittersName);
  });

  it("an editor still reads the suggestion data in the event's meta", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const ev = await getFactories().event({ status: PublishStatus.PUBLISHED, meta: SUGGESTION_META });
    const res = await api.gql("query ($id: Int!) { event(id: $id) { id meta } }", { id: ev.id }, { as: editor });
    expect(res.data?.event?.meta?.suggestionSubmittersEmail).toBe(SUGGESTION_META.suggestionSubmittersEmail);
  });

  it("anonymous locations do not return the location's meta (suggestion data)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ status: PublishStatus.PUBLISHED });
    await testDb().location.update({ where: { id: loc.id }, data: { meta: SUGGESTION_META } });
    const list = await api.gql("query { locations { locations { id meta } } }");
    const one = await api.gql("query ($id: Int!) { location(id: $id) { id meta } }", { id: loc.id });
    expect(list.data?.locations?.locations).toHaveLength(1);
    expect(one.data?.location?.id).toBe(loc.id);
    expect(JSON.stringify([list.data, one.data])).not.toContain(SUGGESTION_META.suggestionSubmittersEmail);
  });
});
