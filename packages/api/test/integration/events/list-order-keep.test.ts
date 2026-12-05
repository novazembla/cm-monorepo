/**
 * Orders that must stay as they are when the API appends `id` as a tie-breaker: the website's
 * events and locations orders, and the tours list by `orderNumber`. The data leaves no ties
 * after the given keys (or breaks them with `id` itself), so today's answer is the expected one.
 */
import { expectData } from "../../support/graphql-result";
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";

const EVENTS = /* GraphQL */ `
  query ($orderBy: JSON) {
    events(orderBy: $orderBy) {
      events { id }
    }
  }
`;
const LOCATIONS = /* GraphQL */ `
  query ($orderBy: JSON) {
    locations(orderBy: $orderBy) {
      locations { id }
    }
  }
`;
const TOURS = /* GraphQL */ `
  query ($orderBy: JSON) {
    tours(orderBy: $orderBy) {
      tours { id }
    }
  }
`;

describe("orders that later steps keep", () => {
  it("AL0-15 events by first date, German title, id answer in that sequence", async () => {
    const api = await startTestApi();
    const f = getFactories();
    // created in a scrambled order; ties on the date are broken by the title, then by the id
    const lateA = await f.event({
      title: "Alpha",
      dates: [{ day: "2030-06-02" }],
    });
    const earlyB = await f.event({
      title: "Bravo",
      dates: [{ day: "2030-06-01" }],
    });
    const earlyA2 = await f.event({
      title: "Alpha",
      dates: [{ day: "2030-06-01" }],
    });
    const earlyA1 = await f.event({
      title: "Alpha",
      dates: [{ day: "2030-06-01" }],
    });
    const [first, second] = [earlyA2, earlyA1].sort((a, b) => a.id - b.id);

    const res = await api.gql<EventsData>(EVENTS, {
      orderBy: [{ firstEventDate: "asc" }, { title_de: "asc" }, { id: "asc" }],
    });

    expect(res.errors).toBeUndefined();
    expect(
      expectData<EventsData>(res).events.events.map((e: { id: number }) => e.id)
    ).toEqual([first.id, second.id, earlyB.id, lateA.id]);
  });

  it("AL0-16 locations by German title, id answer in that sequence", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const charlie = await f.location({
      title: "Charlie",
    });
    const alpha2 = await f.location({ title: "Alpha" });
    const bravo = await f.location({ title: "Bravo" });
    const alpha1 = await f.location({ title: "Alpha" });
    const [first, second] = [alpha2, alpha1].sort((a, b) => a.id - b.id);

    const res = await api.gql<EventsData>(LOCATIONS, {
      orderBy: [{ title_de: "asc" }, { id: "asc" }],
    });

    expect(res.errors).toBeUndefined();
    expect(
      expectData<EventsData>(res).locations.locations.map(
        (l: { id: number }) => l.id
      )
    ).toEqual([first.id, second.id, bravo.id, charlie.id]);
  });

  it("AL0-17 tours by orderNumber answer in orderNumber order", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const third = await f.tour({ orderNumber: 30 });
    const first = await f.tour({ orderNumber: 10 });
    const second = await f.tour({ orderNumber: 20 });

    const res = await api.gql<EventsData>(TOURS, {
      orderBy: { orderNumber: "asc" },
    });

    expect(res.errors).toBeUndefined();
    expect(
      expectData<EventsData>(res).tours.tours.map((t: { id: number }) => t.id)
    ).toEqual([first.id, second.id, third.id]);
  });
});
