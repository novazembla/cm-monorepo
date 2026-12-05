/**
 * berlin.de sync: an update of an imported event leaves the fields the sync does not write
 * (ticket fee, hero image, primary terms, full address, directions) as an editor set them. Status and owner are pinned
 * by resync.test.ts BD-c5.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  setLastMod,
  patchEvent,
  pick,
  variant,
} from "../../fixtures/berlin-de/variants";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  at,
  base,
  eventFor,
  freezeAt,
  importOwner,
  role,
  sync,
} from "./sync-helpers";
import { expectFound } from "../../support/graphql-result";

const FULL_ADDRESS = {
  street1: "Parkweg",
  houseNumber: "7",
  postCode: "10115",
  city: "Berlin",
};

describe("berlin.de sync – fields the sync does not write", () => {
  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it("an update keeps ticket fee, hero image, primary terms, full address and directions of the event (EP-07)", async () => {
    const id = role("multiDate");
    await sync(variant(base(), pick([id]), setLastMod("all", at("07:00"))));
    const created = expectFound(await eventFor(id), "created");
    expect(created).toBeDefined();

    const [konzert] = getBaseline().eventType.terms;
    const hero = await getFactories().image();
    await testDb().event.update({
      where: { id: created.id },
      data: {
        ticketFee: "12 EUR, ermäßigt 8 EUR",
        fullAddress: FULL_ADDRESS,
        directions: "Vom Tor links, dann die Treppe hinauf",
        heroImage: { connect: { id: hero.id } },
        primaryTerms: { connect: [{ id: konzert.id }] },
      },
    });

    freezeAt("09:00");
    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", at("08:30")),
        patchEvent(id, { event_titel_de: "Titel nach Änderung" })
      )
    );

    const after = await testDb().event.findUnique({
      where: { id: created.id },
      include: { primaryTerms: true },
    });
    expect(after?.title_de).toBe("Titel nach Änderung");
    expect(after?.ticketFee).toBe("12 EUR, ermäßigt 8 EUR");
    expect(after?.heroImageId).toBe(hero.id);
    expect(after?.fullAddress).toEqual(FULL_ADDRESS);
    expect(after?.directions).toBe("Vom Tor links, dann die Treppe hinauf");
    expect(after?.primaryTerms.map((t) => t.id)).toEqual([konzert.id]);
  });

  it("an update keeps the own place, its point, directions, place terms and the venue link of the event", async () => {
    const id = role("multiDate");
    const feed = base();
    const venue = feed.events[id].event_veranstaltungsort_id as number;
    const location = await getFactories().location({ eventLocationId: venue });
    await sync(variant(feed, pick([id]), setLastMod("all", at("07:00"))));
    const created = expectFound(await eventFor(id), "created");
    expect(created).toBeDefined();
    expect(
      (
        await testDb().event.findUnique({
          where: { id: created.id },
          include: { locations: true },
        })
      )?.locations.map((l) => l.id)
    ).toEqual([location.id]);

    const taxonomy = await getFactories().taxonomy({
      name: "Institution",
      modules: ["event"],
      terms: ["Museum"],
    });
    await testDb().event.update({
      where: { id: created.id },
      data: {
        hasOwnPlace: true,
        lat: 52.52,
        lng: 13.405,
        fullAddress: FULL_ADDRESS,
        directions: "Vom Tor links, dann die Treppe hinauf",
        placeTerms: { connect: [{ id: taxonomy.terms[0].id }] },
      },
    });

    freezeAt("09:00");
    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", at("08:30")),
        patchEvent(id, { event_titel_de: "Titel nach Änderung" })
      )
    );

    const after = await testDb().event.findUnique({
      where: { id: created.id },
      include: { placeTerms: true, locations: true },
    });
    expect(after?.title_de).toBe("Titel nach Änderung");
    expect(after).toMatchObject({
      hasOwnPlace: true,
      lat: 52.52,
      lng: 13.405,
      directions: "Vom Tor links, dann die Treppe hinauf",
    });
    expect(after?.fullAddress).toEqual(FULL_ADDRESS);
    expect(after?.placeTerms.map((t) => t.id)).toEqual([taxonomy.terms[0].id]);
    expect(after?.locations.map((l) => l.id)).toEqual([location.id]);
  });
});
