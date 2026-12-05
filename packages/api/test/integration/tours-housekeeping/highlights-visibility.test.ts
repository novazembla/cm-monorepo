/**
 * Visibility of locations inside public homepage highlights, checked next to the tour highlight
 * cases: the anonymous `event` query leaves out locations that are not PUBLISHED, and the tour
 * highlights leave out stops at such locations. An event highlight should follow the same rule.
 * Highlights are stored as `[{ type, id, item: { id } }]`, as the admin settings form stores them.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { expectData } from "../../support/graphql-result";
import { PublishStatus } from "../../support/factories";

const HOMEPAGE = "query { homepage { highlights } }";
type Highlight = {
  type: string;
  id: number;
  location?: { id: number } | null;
};
const PUBLIC_EVENT = /* GraphQL */ `
  query ($id: Int) {
    event(id: $id) { id locations { id } }
  }
`;

async function eventHighlight(locationStatus: number) {
  const f = getFactories();
  const loc = await f.location({
    title: "Spielstätte",
    status: locationStatus,
  });
  const ev = await f.event({ title: "Konzert", locationIds: [loc.id] });
  await f.setting({
    scope: "homepage",
    key: "highlights",
    json: [{ type: "event", id: ev.id, item: { id: ev.id } }],
  });
  return { loc, ev };
}

async function highlightOf(id: number) {
  const api = await startTestApi();
  const res = await api.gql(HOMEPAGE);
  expect(res.errors).toBeUndefined();
  return expectData<{ homepage: { highlights: Highlight[] } }>(
    res
  ).homepage.highlights.find((h) => h.type === "event" && h.id === id);
}

describe("homepage event highlights: location visibility", () => {
  it("an event highlight shows its published location (T-H6)", async () => {
    const { loc, ev } = await eventHighlight(PublishStatus.PUBLISHED);

    const highlight = await highlightOf(ev.id);

    expect(highlight?.location).toMatchObject({
      id: loc.id,
      title: { de: "Spielstätte", en: "Spielstätte" },
    });
  });

  it("KB-10305 an event highlight leaves out a location that is not published, as the anonymous event query does (T-H6)", async () => {
    const { loc, ev } = await eventHighlight(PublishStatus.DRAFT);
    const api = await startTestApi();
    const pub = await api.gql(PUBLIC_EVENT, { id: ev.id });
    expect(pub.errors).toBeUndefined();
    expect(
      expectData<{ event: { locations: unknown[] } }>(pub).event.locations
    ).toEqual([]);

    const highlight = await highlightOf(ev.id);

    expect({
      highlighted: !!highlight,
      locationId: highlight?.location?.id ?? null,
    }).toEqual({ highlighted: true, locationId: null });
    expect(JSON.stringify(highlight)).not.toContain(loc.slug.de);
  });
});
