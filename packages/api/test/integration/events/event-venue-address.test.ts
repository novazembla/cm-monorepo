/**
 * The public event documents read the venue's address and its terms (with `taxonomyId` and `iconKey`).
 */
import { expectData, expectFound } from "../../support/graphql-result";
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";

const EVENT_VENUES_QUERY = /* GraphQL */ `
  query eventVenues($slug: String) {
    event(slug: $slug) {
      id
      locations {
        id
        title
        address
        terms {
          id
          taxonomyId
          iconKey
        }
      }
    }
  }
`;

const EVENTS_VENUE_ADDRESS_QUERY = /* GraphQL */ `
  query {
    events {
      events {
        id
        locations {
          id
          address
        }
      }
    }
  }
`;

const ADDRESS = {
  street1: "Unter den Linden",
  houseNumber: "1",
  postCode: "10117",
  city: "Berlin",
};

describe("event venues in the public view", () => {
  async function setup() {
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Barrierefreiheit",
      modules: ["event", "location"],
      hasIcons: true,
      terms: ["Rollstuhl", "Aufzug"],
    });
    const [wheelchair, lift] = tax.terms;
    await testDb().term.update({
      where: { id: wheelchair.id },
      data: { iconKey: "wheelchair" },
    });
    await testDb().term.update({
      where: { id: lift.id },
      data: { iconKey: "lift" },
    });
    const venue = await f.location({
      title: "Galerie",
      address: ADDRESS,
      terms: [wheelchair.id, lift.id],
    });
    const hidden = await f.location({
      title: "Versteckt",
      status: PublishStatus.DRAFT,
      address: ADDRESS,
    });
    const ev = await f.event({
      status: PublishStatus.PUBLISHED,
      slug: { de: "mit-ort", en: "with-venue" },
      locationIds: [venue.id, hidden.id],
    });
    return { tax, wheelchair, lift, venue, hidden, ev };
  }

  it("event(slug) answers the published venue with address and terms (taxonomyId, iconKey), not the unpublished one", async () => {
    const api = await startTestApi();
    const { tax, wheelchair, lift, venue, ev } = await setup();

    const res = await api.gql<EventsData>(EVENT_VENUES_QUERY, {
      slug: "mit-ort",
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.event?.id).toBe(ev.id);
    const locations = expectData<EventsData>(res).event.locations;
    expect(locations).toHaveLength(1);
    expect(locations[0]?.id).toBe(venue.id);
    expect(locations[0]?.address).toMatchObject(ADDRESS);
    expect(
      [...(locations[0]?.terms ?? [])].sort(
        (a: { id: number }, b: { id: number }) => a.id - b.id
      )
    ).toEqual([
      { id: wheelchair.id, taxonomyId: tax.id, iconKey: "wheelchair" },
      { id: lift.id, taxonomyId: tax.id, iconKey: "lift" },
    ]);
  });

  it("the event list answers the published venue's address", async () => {
    const api = await startTestApi();
    const { venue, ev } = await setup();

    const res = await api.gql<EventsData>(EVENTS_VENUE_ADDRESS_QUERY);
    expect(res.errors).toBeUndefined();
    const item = expectFound(
      expectData<EventsData>(res).events.events.find(
        (e: { id: number }) => e.id === ev.id
      )
    );
    expect(item.locations).toHaveLength(1);
    expect(item.locations[0]?.id).toBe(venue.id);
    expect(item.locations[0]?.address).toMatchObject(ADDRESS);
  });
});
