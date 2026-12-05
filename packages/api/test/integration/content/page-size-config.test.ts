/**
 * The site config's top-level `defaultPageSize` (as `packages/api/test/fixtures/site-config/culturemap.js` sets it)
 * must decide how many events a list returns when the caller sends no `pageSize`.
 *
 * Own file: the GraphQL types are imported at the top, before `startTestApi()` merges
 * the config, as in production (`apps/api/src/index.ts` loads the API package before it
 * merges `culturemap.js`).
 */
import type { ListData } from "./types";
import "../../../src/schema/schema";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";

describe("defaultPageSize from the site config", () => {
  it("events without pageSize returns as many events as the site config's defaultPageSize", async () => {
    const api = await startTestApi({ config: { defaultPageSize: 2 } });
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.event();

    const res = await api.gql<ListData<"events">>(
      "query { events { totalCount events { id } } }"
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.events?.totalCount).toBe(3);
    expect(res.data?.events?.events).toHaveLength(2);
  });

  it("an explicit pageSize wins over the site config's defaultPageSize", async () => {
    const api = await startTestApi({ config: { defaultPageSize: 2 } });
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.event();

    const res = await api.gql<ListData<"events">>(
      "query { events(pageSize: 3) { totalCount events { id } } }"
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.events?.events).toHaveLength(3);
  });

  it("a declared pageSize variable that is not sent uses the site config's defaultPageSize", async () => {
    const api = await startTestApi({ config: { defaultPageSize: 2 } });
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.event();

    const res = await api.gql<ListData<"events">>(
      "query ($pageSize: Int) { events(pageSize: $pageSize) { totalCount events { id } } }",
      {}
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.events?.totalCount).toBe(3);
    expect(res.data?.events?.events).toHaveLength(2);
  });

  it("locations without pageSize returns as many locations as the site config's defaultPageSize", async () => {
    const api = await startTestApi({ config: { defaultPageSize: 2 } });
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.location();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ListData<"locations">>(
      "query { locations { totalCount locations { id } } }",
      undefined,
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.locations?.totalCount).toBe(3);
    expect(res.data?.locations?.locations).toHaveLength(2);
  });
});
