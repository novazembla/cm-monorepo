/**
 * `quickSearch` gives an event the point of its first PUBLISHED venue, and `null` when it
 * has no published venue.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories } from "../../../support/db";
import { PublishStatus } from "../../../support/factories";

const QUICK_SEARCH = /* GraphQL */ `
  query quickSearch($search: String!, $lang: String!, $modules: [String]) {
    quickSearch(search: $search, lang: $lang, modules: $modules) {
      module
      items { id type geopoint { lat lng } }
    }
  }
`;

type Data = {
  quickSearch: {
    module: string;
    items: { id: number; geopoint: { lat: number; lng: number } | null }[];
  }[];
};

describe("quickSearch event geopoint", () => {
  it("is the first published venue's point, and null without one (EP-05)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const draftVenue = await f.location({
      title: "Ortssuche Entwurf",
      status: PublishStatus.DRAFT,
      lat: 10.5,
      lng: 20.5,
    });
    const venue = await f.location({
      title: "Ortssuche Haus",
      lat: 52.4,
      lng: 13.1,
    });
    const withVenue = await f.event({
      title: "Ortssuche Mit Ort",
      locationIds: [draftVenue.id, venue.id],
    });
    const withoutVenue = await f.event({ title: "Ortssuche Ohne Ort" });
    const onlyDraftVenue = await f.event({
      title: "Ortssuche Nur Entwurf",
      locationIds: [draftVenue.id],
    });

    const res = await api.gql<Data>(QUICK_SEARCH, {
      search: "Ortssuche",
      lang: "de",
      modules: ["event"],
    });
    expect(res.errors).toBeUndefined();
    const items = res.data?.quickSearch.find(
      (r) => r.module === "event"
    )?.items;
    const point = (id: number) => items?.find((i) => i.id === id)?.geopoint;
    expect(items).toHaveLength(3);
    expect(point(withVenue.id)).toEqual({ lat: 52.4, lng: 13.1 });
    expect(point(withoutVenue.id)).toBeNull();
    expect(point(onlyDraftVenue.id)).toBeNull();
  });
});
