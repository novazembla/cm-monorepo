/**
 * The site config's top-level `defaultPageSize` (as `apps/api/culturemap.js` sets it)
 * must decide how many events a list returns when the caller sends no `pageSize`.
 *
 * Own file: the GraphQL types are imported at the top, before `startTestApi()` merges
 * the config, as in production (`apps/api/src/index.ts` loads the API package before it
 * merges `culturemap.js`).
 */
import "../../../src/nexus-graphql/types/nexusTypesEvent";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";

describe("defaultPageSize from the site config", () => {
  it("[BUG] F36 events without pageSize returns as many events as the site config's defaultPageSize", async () => {
    const api = await startTestApi({ config: { defaultPageSize: 2 } });
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.event();

    const res = await api.gql("query { events { totalCount events { id } } }");
    expect(res.errors).toBeUndefined();
    expect(res.data?.events?.totalCount).toBe(3);
    expect(res.data?.events?.events).toHaveLength(2);
  });
});
