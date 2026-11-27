/**
 * berlin.de sync: an update of an imported event leaves the fields the sync does not write
 * (ticket fee, hero image, primary terms) as an editor set them. Status and owner are pinned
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

describe("berlin.de sync – fields the sync does not write", () => {
  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it("an update keeps ticket fee, hero image and primary terms of the event (EP-07)", async () => {
    const id = role("multiDate");
    await sync(variant(base(), pick([id]), setLastMod("all", at("07:00"))));
    const created = await eventFor(id);
    expect(created).toBeDefined();

    const [konzert] = getBaseline().eventType.terms;
    const hero = await getFactories().image();
    await testDb().event.update({
      where: { id: created!.id },
      data: {
        ticketFee: "12 EUR, ermäßigt 8 EUR",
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
      where: { id: created!.id },
      include: { primaryTerms: true },
    });
    expect(after?.title_de).toBe("Titel nach Änderung");
    expect(after?.ticketFee).toBe("12 EUR, ermäßigt 8 EUR");
    expect(after?.heroImageId).toBe(hero.id);
    expect(after?.primaryTerms.map((t) => t.id)).toEqual([konzert.id]);
  });
});
