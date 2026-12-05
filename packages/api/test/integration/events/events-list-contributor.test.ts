/**
 * What a contributor's admin list returns today, for events and locations: only the records
 * the contributor owns, in every status. Another user's published record is not in the list.
 * The query is the one the admin app sends (`EVENTS_INDEX_QUERY`, `LOCATIONS_INDEX_QUERY`).
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { LOCATIONS_INDEX_QUERY } from "../locations/documents";
import { EVENTS_INDEX_QUERY } from "./documents";
import { idsOf } from "./helpers";

const { DRAFT, PUBLISHED } = PublishStatus;
const VARIABLES = {
  pageIndex: 0,
  pageSize: 30,
  orderBy: { updatedAt: "desc" },
};

describe("a contributor's admin list", () => {
  it("AL0-13 events: own draft and own published come back, another user's draft and published do not", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const own = base.users.contributor.id;
    const other = base.users.editor.id;
    const ownDraft = await f.event({ ownerId: own, status: DRAFT });
    const ownPublished = await f.event({ ownerId: own, status: PUBLISHED });
    await f.event({ ownerId: other, status: DRAFT });
    await f.event({ ownerId: other, status: PUBLISHED });

    const contributor = await api.loginAs("contributor");
    const res = await api.gql<EventsData>(EVENTS_INDEX_QUERY, VARIABLES, {
      as: contributor,
    });

    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events).sort((a, b) => a - b)).toEqual(
      [ownDraft.id, ownPublished.id].sort((a, b) => a - b)
    );
    expect(res.data?.events?.totalCount).toBe(2);
    expect(
      res.data?.events?.events.every(
        (e: { ownerId: number }) => e.ownerId === own
      )
    ).toBe(true);
  });

  it("AL0-14 locations: own draft and own published come back, another user's draft and published do not", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const own = base.users.contributor.id;
    const other = base.users.editor.id;
    const ownDraft = await f.location({ ownerId: own, status: DRAFT });
    const ownPublished = await f.location({ ownerId: own, status: PUBLISHED });
    await f.location({ ownerId: other, status: DRAFT });
    await f.location({ ownerId: other, status: PUBLISHED });

    const contributor = await api.loginAs("contributor");
    const res = await api.gql<EventsData>(LOCATIONS_INDEX_QUERY, VARIABLES, {
      as: contributor,
    });

    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.locations?.locations).sort((a, b) => a - b)).toEqual(
      [ownDraft.id, ownPublished.id].sort((a, b) => a - b)
    );
    expect(res.data?.locations?.totalCount).toBe(2);
  });
});
