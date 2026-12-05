/**
 * `homepage` query: highlights and the mission statement page from the homepage settings.
 * Settings rows are stored as the admin settings form stores them (`value: { json }`).
 */
import type { Row } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { connectLocationTerms, contentPage, contentSetting } from "./helpers";
import { expectFound } from "../../support/graphql-result";

const HOMEPAGE =
  "query { homepage { highlights missionStatementPage missionStatement } }";

/** A published location with one term of the "type of institution" taxonomy, mapped in the settings. */
async function locationHighlight() {
  const f = getFactories();
  const tax = await f.taxonomy({
    name: "Art der Einrichtung",
    modules: ["location"],
    terms: [{ name: "Museum", nameEn: "Museum" }],
  });
  const base = getBaseline();
  await testDb().setting.update({
    where: { key: "taxMapping" },
    data: {
      value: {
        json: {
          eventType: String(base.eventType.taxonomyId),
          typeOfInstitution: String(tax.id),
        },
      },
    },
  });
  const loc = await f.location({ title: "Stadtmuseum" });
  await connectLocationTerms(loc.id, [tax.terms[0].id]);
  await contentSetting("homepage", "highlights", [
    { type: "location", id: loc.id, item: { id: loc.id } },
  ]);
  return { loc, term: tax.terms[0] };
}

interface HomepageData {
  homepage?: {
    missionStatementPage?: unknown;
    highlights?: (Row & { id: number })[];
  } | null;
}

describe("homepage", () => {
  it("returns a published mission statement page and the location highlight", async () => {
    const api = await startTestApi();
    const { loc } = await locationHighlight();
    const page = await contentPage({ title: "Leitbild" });
    await contentSetting("homepage", "missionStatementPage", { id: page.id });

    const res = await api.gql<HomepageData>(HOMEPAGE);
    expect(res.errors).toBeUndefined();
    expect(res.data?.homepage?.missionStatementPage).toMatchObject({
      id: page.id,
      title: { de: "Leitbild", en: "Leitbild" },
    });
    expect(res.data?.homepage?.highlights).toEqual([
      expect.objectContaining({ id: loc.id, type: "location" }),
    ]);
  });

  it("a missing mission statement page leaves it out and still returns the homepage", async () => {
    const api = await startTestApi();
    const { loc } = await locationHighlight();
    await contentSetting("homepage", "missionStatementPage", { id: 999999 });

    const res = await api.gql<HomepageData>(HOMEPAGE);
    expect(res.errors).toBeUndefined();
    expect(res.data?.homepage?.missionStatementPage ?? null).toBeNull();
    expect(res.data?.homepage?.highlights).toEqual([
      expect.objectContaining({ id: loc.id, type: "location" }),
    ]);
  });

  it("a location highlight lists the location's term of the type-of-institution taxonomy", async () => {
    const api = await startTestApi();
    const { loc, term } = await locationHighlight();

    const res = await api.gql<HomepageData>(HOMEPAGE);
    expect(res.errors).toBeUndefined();
    const highlight = res.data?.homepage?.highlights?.find(
      (h: { id: number }) => h.id === loc.id
    );
    expect(highlight?.terms).toEqual([
      {
        id: term.id,
        name: { de: "Museum", en: "Museum" },
        slug: expect.any(Object),
      },
    ]);
  });

  describe("an event highlight and its own place", () => {
    const venuePoint = { lat: 52.5, lng: 13.4 };
    const ownPoint = { lat: 52.45, lng: 13.55 };

    async function eventHighlight(o: {
      hasOwnPlace: boolean;
      storedPoint: boolean;
      venue: "published" | "none" | "unpublished";
    }) {
      const f = getFactories();
      const venue =
        o.venue === "none"
          ? null
          : await f.location({
              title: "Spielort",
              ...(o.venue === "published"
                ? venuePoint
                : { lat: 52.55, lng: 13.45, status: PublishStatus.DRAFT }),
            });
      const event = await f.event({
        title: "Konzert",
        locationIds: venue ? [venue.id] : [],
      });
      await testDb().event.update({
        where: { id: event.id },
        data: {
          hasOwnPlace: o.hasOwnPlace,
          lat: o.storedPoint ? ownPoint.lat : null,
          lng: o.storedPoint ? ownPoint.lng : null,
        },
      });
      await contentSetting("homepage", "highlights", [
        { type: "event", id: event.id, item: { id: event.id } },
      ]);
      return { event, venue };
    }

    it("with its own place on, answers the switch and the event's own point, not the venue's", async () => {
      const api = await startTestApi();
      const { event, venue } = await eventHighlight({
        hasOwnPlace: true,
        storedPoint: true,
        venue: "published",
      });

      const res = await api.gql<HomepageData>(HOMEPAGE);
      expect(res.errors).toBeUndefined();
      expect(res.data?.homepage?.highlights).toEqual([
        expect.objectContaining({
          id: event.id,
          type: "event",
          hasOwnPlace: true,
          lat: ownPoint.lat,
          lng: ownPoint.lng,
          location: expect.objectContaining({
            id: expectFound(venue, "venue").id,
            lat: venuePoint.lat,
            lng: venuePoint.lng,
          }),
        }),
      ]);
    });

    it("with its own place off, answers the venue's point, not the stored own point", async () => {
      const api = await startTestApi();
      const { event, venue } = await eventHighlight({
        hasOwnPlace: false,
        storedPoint: true,
        venue: "published",
      });

      const res = await api.gql<HomepageData>(HOMEPAGE);
      expect(res.errors).toBeUndefined();
      expect(res.data?.homepage?.highlights).toEqual([
        expect.objectContaining({
          id: event.id,
          hasOwnPlace: false,
          lat: venuePoint.lat,
          lng: venuePoint.lng,
          location: expect.objectContaining({
            id: expectFound(venue, "venue").id,
          }),
        }),
      ]);
    });

    it("with its own place off and no published location, answers no point", async () => {
      const api = await startTestApi();
      const { event } = await eventHighlight({
        hasOwnPlace: false,
        storedPoint: true,
        venue: "none",
      });

      const res = await api.gql<HomepageData>(HOMEPAGE);
      expect(res.errors).toBeUndefined();
      const [highlight] = res.data?.homepage?.highlights ?? [];
      expect(highlight).toMatchObject({
        id: event.id,
        hasOwnPlace: false,
        lat: null,
        lng: null,
        location: null,
      });
      expect(highlight).toHaveProperty("title");
      expect(highlight).toHaveProperty("dates");
    });

    it("with its own place off and only an unpublished venue, answers no point and no location", async () => {
      const api = await startTestApi();
      const { event } = await eventHighlight({
        hasOwnPlace: false,
        storedPoint: true,
        venue: "unpublished",
      });

      const res = await api.gql<HomepageData>(HOMEPAGE);
      expect(res.errors).toBeUndefined();
      const [highlight] = res.data?.homepage?.highlights ?? [];
      expect(highlight).toMatchObject({
        id: event.id,
        hasOwnPlace: false,
        lat: null,
        lng: null,
        location: null,
      });
    });
  });
});
