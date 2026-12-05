/**
 * The site config `packages/api/test/fixtures/site-config/culturemap.js` lists private keys per content type
 * (`privateJSONDataKeys`, documented as "keys stripped from DAO output"); its test keys
 * are `test2` (location) and `test3` (event). The output blacklist also strips nested
 * object keys, so a test key inside `meta` must not reach an API caller.
 *
 * Own file: the DAO modules are imported at the top, before `startTestApi()` merges
 * the site config, as in production (`apps/api/src/index.ts` loads the API package
 * before it merges `culturemap.js`).
 */
import "../../../src/dao/event";
import "../../../src/dao/location";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";

describe("privateJSONDataKeys from the site config", () => {
  it("the event test key from culturemap.js is stripped from event output", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      meta: { test3: "geheim", source: "test" },
    });

    const res = await api.gql<{ event?: { meta?: unknown } | null }>(
      "query ($id: Int!) { event(id: $id) { id meta } }",
      { id: ev.id }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.event?.meta).toEqual({ source: "test" });
  });

  it("the location test key from culturemap.js is stripped from location output", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    await testDb().location.update({
      where: { id: loc.id },
      data: { meta: { test2: "geheim", source: "test" } },
    });
    // location meta is shown to logged-in content users only
    const editor = await api.loginAs("editor");

    const res = await api.gql<{ location?: { meta?: unknown } | null }>(
      "query ($id: Int!) { location(id: $id) { id meta } }",
      { id: loc.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.location?.meta).toEqual({ source: "test" });
  });

  it("built-in private keys stay hidden: fullText is not part of the event output", async () => {
    await startTestApi();
    const ev = await getFactories().event();
    const prismaRow = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(prismaRow?.fullText).toBeTruthy();

    const { daoEvent } = await import("../../../src/dao/event");
    const { defineSystemAbility } = await import("@culturemap/core");
    const out = (await daoEvent.getById(
      defineSystemAbility(),
      ev.id
    )) as Record<string, unknown>;
    expect(out).not.toHaveProperty("fullText");
  });
});
