/**
 * WP3 – berlin.de sync, second runs: skip/update logic, deletes, sweep, taken-over events
 * (plan Appendix C: BD-c2–c6, c21–c23b, c26, c34).
 *
 * Run 1 at the recorded day 08:00 Berlin, run 2 at 09:00 (same day, so "today" is unchanged).
 * "Unchanged" events get event_last_mod before run 1; "changed" ones get 08:30 (after run 1).
 * Skipped vs updated is told apart by the EventDate ids (an update deletes and re-creates them).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus, PublishStatus } from "../../support/factories";
import { berlin, addDays } from "../../support/time";
import {
  eventIdAsString,
  patchEvent,
  pick,
  removeEvent,
  setLastMod,
  setTermine,
  termin,
  variant,
} from "../../fixtures/berlin-de/variants";
import {
  DAY,
  asStrings,
  at,
  base,
  eventFor,
  eventHash,
  events,
  freezeAt,
  importOwner,
  importRows,
  role,
  sync,
  lastUpdateOf,
} from "./sync-helpers";
import { expectFound } from "../../support/graphql-result";

const RUN1 = "08:00";
const RUN2 = "09:00";
const UNCHANGED = () => at("07:00");
const CHANGED = () => at("08:30");

const dateIds = (e: { dates: { id: number }[] } | undefined) =>
  e ? e.dates.map((d) => d.id).sort((a, b) => a - b) : [];

describe("berlin.de sync – second run", () => {
  let owner: { id: number };

  beforeEach(async () => {
    freezeAt(RUN1);
    owner = await importOwner();
  });

  /** Two recorded events, both unchanged since before run 1. */
  const ids = () => [role("multiDate"), role("paid")];
  const unchangedFeed = () =>
    variant(base(), pick(ids()), setLastMod("all", UNCHANGED()));

  it("BD-c2 a second run of the same feed creates no duplicates and skips the unchanged events (dates untouched)", async () => {
    const feed = unchangedFeed();
    await sync(feed);
    const before = await events();
    expect(before).toHaveLength(2);

    freezeAt(RUN2);
    await sync(feed);

    const after = await events();
    expect(after.map((e) => e.id)).toEqual(before.map((e) => e.id));
    for (const e of after) {
      const b = expectFound(
        before.find((x) => x.id === e.id),
        "b"
      );
      expect(dateIds(e)).toEqual(dateIds(b));
      expect(lastUpdateOf(e)).toBe(lastUpdateOf(b));
    }
    const rows = await importRows();
    expect(rows.map((r) => r.status)).toEqual([
      DataImportStatus.PROCESSED,
      DataImportStatus.PROCESSED,
    ]);
    expect(
      asStrings(rows[1].log).filter((l) => /aktuell/.test(l))
    ).toHaveLength(2);
  });

  it("BD-c3 with CALENDAR_UPDATE_ALL=1 unchanged events are updated", async () => {
    const feed = unchangedFeed();
    await sync(feed);
    const before = await events();

    freezeAt(RUN2);
    await sync(feed, { CALENDAR_UPDATE_ALL: "1" });

    const after = await events();
    expect(after.map((e) => e.id)).toEqual(before.map((e) => e.id));
    for (const e of after) {
      const b = expectFound(
        before.find((x) => x.id === e.id),
        "b"
      );
      expect(e.dates).toHaveLength(b.dates.length);
      expect(dateIds(e)).not.toEqual(dateIds(b));
      expect(lastUpdateOf(e)).toBe(at(RUN2).toUTCString());
    }
  });

  it("CALENDAR_UPDATE_ALL=0 is treated as off: unchanged events are skipped", async () => {
    const feed = unchangedFeed();
    await sync(feed);
    const before = await events();

    freezeAt(RUN2);
    await sync(feed, { CALENDAR_UPDATE_ALL: "0" });

    const after = await events();
    expect(after.map((e) => e.id)).toEqual(before.map((e) => e.id));
    for (const e of after) {
      const b = expectFound(
        before.find((x) => x.id === e.id),
        "b"
      );
      expect(dateIds(e)).toEqual(dateIds(b));
    }
  });

  it("BD-c5 a changed event: title updated, dates replaced, status and owner kept (editor unpublish preserved)", async () => {
    const id = role("multiDate");
    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", UNCHANGED()),
        setTermine(id, [
          termin({ day: addDays(DAY, 3), from: "15:00", to: "18:00" }),
          termin({ day: addDays(DAY, 10), from: "15:00", to: "18:00" }),
        ])
      )
    );
    const created = expectFound(await eventFor(id), "created");
    expect(created).toBeDefined();
    // editor unpublishes the event and hands it to another user
    const other = getBaseline().users.administrator.id;
    await testDb().event.update({
      where: { id: created.id },
      data: { status: PublishStatus.DRAFT, owner: { connect: { id: other } } },
    });

    freezeAt(RUN2);
    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", CHANGED()),
        patchEvent(id, { event_titel_de: "LiteraturDialog geändert" }),
        setTermine(id, [
          // first termin removed, second kept, one added
          termin({ day: addDays(DAY, 10), from: "15:00", to: "18:00" }),
          termin({ day: addDays(DAY, 20), from: "16:00", to: "19:00" }),
        ])
      )
    );

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.id).toBe(created.id);
    expect(e.title_de).toBe("LiteraturDialog geändert");
    expect(e.dates.map((d) => d.begin.toISOString())).toEqual([
      berlin(`${addDays(DAY, 10)} 15:00`).toISOString(),
      berlin(`${addDays(DAY, 20)} 16:00`).toISOString(),
    ]);
    expect(e.firstEventDate?.toISOString()).toBe(
      berlin(addDays(DAY, 10)).toISOString()
    );
    expect(e.lastEventDate?.toISOString()).toBe(
      berlin(addDays(DAY, 20)).toISOString()
    );
    expect(e.status).toBe(PublishStatus.DRAFT);
    expect(e.ownerId).toBe(other);
    expect(owner.id).not.toBe(other);
  });

  it("BD-c6 a location that becomes resolvable is linked to an unchanged event despite its older last_mod", async () => {
    const id = role("paid");
    const feed = variant(base(), pick([id]), setLastMod("all", UNCHANGED()));
    await sync(feed);
    const before = expectFound(await eventFor(id), "before");
    expect(before).toBeDefined();
    expect(before.locations).toEqual([]);

    const loc = await getFactories().location({
      eventLocationId: feed.events[id].event_veranstaltungsort_id,
    });
    freezeAt(RUN2);
    await sync(feed);

    const after = expectFound(await eventFor(id), "after");
    expect(after).toBeDefined();
    expect(after.id).toBe(before.id);
    expect(after.locations.map((l) => l.id)).toEqual([loc.id]);
  });

  it("BD-c21 an imported event without future termine is hard-deleted (Q3)", async () => {
    const id = role("paid");
    const keep = role("multiDate");
    await sync(
      variant(base(), pick([id, keep]), setLastMod("all", UNCHANGED()))
    );
    const gone = expectFound(await eventFor(id), "gone");
    expect(gone).toBeDefined();

    freezeAt(RUN2);
    await sync(
      variant(
        base(),
        pick([id, keep]),
        setLastMod("all", UNCHANGED()),
        setTermine(id, [termin({ day: addDays(DAY, -2) })])
      )
    );

    expect(
      await testDb().event.findUnique({ where: { id: gone.id } })
    ).toBeNull();
    expect(
      await testDb().eventDate.count({ where: { eventId: gone.id } })
    ).toBe(0);
    expect(await eventFor(keep)).toBeDefined();
    const log = asStrings((await importRows())[1].log);
    expect(
      log.some(
        (l) =>
          l.includes(`berlin.de id: ${id}`) &&
          /keine zukünftigen Termine/.test(l)
      )
    ).toBe(true);
  });

  it("BD-c22 an imported event absent from the feed is removed by the sweep; one with importedEventHash null is kept", async () => {
    const f = getFactories();
    const swept = await f.event({
      title: "Nicht mehr im Feed",
      isImported: true,
      importedEventHash: eventHash(9000099),
    });
    const noHash = await f.event({
      title: "Ohne Hash",
      isImported: true,
      importedEventHash: null,
    });
    const id = role("paid");

    await sync(variant(base(), pick([id])));

    expect(
      await testDb().event.findUnique({ where: { id: swept.id } })
    ).toBeNull();
    expect(
      await testDb().event.findUnique({ where: { id: noHash.id } })
    ).not.toBeNull();
    expect(await eventFor(id)).toBeDefined();
  });

  it("BD-c22 an event removed from the feed between two runs is deleted on the second run", async () => {
    const a = role("paid");
    const b = role("multiDate");
    await sync(variant(base(), pick([a, b]), setLastMod("all", UNCHANGED())));
    const removed = expectFound(await eventFor(b), "removed");
    expect(removed).toBeDefined();

    freezeAt(RUN2);
    await sync(
      variant(
        base(),
        pick([a, b]),
        setLastMod("all", UNCHANGED()),
        removeEvent(b)
      )
    );

    expect(
      await testDb().event.findUnique({ where: { id: removed.id } })
    ).toBeNull();
    expect(await eventFor(a)).toBeDefined();
  });

  it("BD-c23 a taken-over event (isImported false, same hash) present in the feed with changes is not modified", async () => {
    const id = role("multiDate");
    const taken = await getFactories().event({
      title: "Vom Redakteur übernommen",
      isImported: false,
      importedEventHash: eventHash(id),
      status: PublishStatus.DRAFT,
      dates: [{ day: "2030-05-01" }],
    });
    const before = expectFound(await events()).find(
      (e) => e.id === taken.id,
      "before"
    );

    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", CHANGED()),
        patchEvent(id, { event_titel_de: "Neuer Titel" })
      )
    );

    const all = await events();
    expect(all).toHaveLength(1);
    expect(all[0]).toEqual(before);
    const log = asStrings((await importRows())[0].log);
    expect(
      log.some(
        (l) => l.includes(`berlin.de id: ${id}`) && /ausgenommen/.test(l)
      )
    ).toBe(true);
  });

  it("BD-c23b a taken-over event (isImported false) absent from the feed is not deleted", async () => {
    const taken = await getFactories().event({
      title: "Übernommen",
      isImported: false,
      importedEventHash: eventHash(9000098),
    });
    const before = expectFound(await events()).find(
      (e) => e.id === taken.id,
      "before"
    );

    await sync(variant(base(), pick([role("paid")])));

    const after = (await events()).find((e) => e.id === taken.id);
    expect(after).toEqual(before);
  });

  it("an event whose event_id arrives as a string on the second run is updated in place (id stable), not deleted and re-created", async () => {
    const id = role("paid");
    await sync(variant(base(), pick([id]), setLastMod("all", UNCHANGED())));
    const first = expectFound(await eventFor(id), "first");
    expect(first).toBeDefined();

    freezeAt(RUN2);
    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", CHANGED()),
        patchEvent(id, { event_titel_de: "DAS KLEINE THEATER (neu)" }),
        eventIdAsString(id)
      )
    );

    const all = await events();
    expect(all).toHaveLength(1);
    expect(all[0].title_de).toBe("DAS KLEINE THEATER (neu)");
    expect(all[0].id).toBe(first.id);
  });

  it("BD-c34 manually added locations and terms on an imported event are replaced by the feed's when the event changes (Q7)", async () => {
    const id = role("paid");
    const feed1 = variant(base(), pick([id]), setLastMod("all", UNCHANGED()));
    const venueLoc = await getFactories().location({
      eventLocationId: feed1.events[id].event_veranstaltungsort_id,
    });
    await sync(feed1);
    const created = expectFound(await eventFor(id), "created");
    expect(created).toBeDefined();
    const feedTermIds = created.terms.map((t) => t.id);
    expect(feedTermIds.length).toBeGreaterThan(0);
    expect(created.locations.map((l) => l.id)).toEqual([venueLoc.id]);

    const manualLoc = await getFactories().location({ title: "Manuell" });
    const manualTerm = expectFound(
      getBaseline().eventType.terms.find((t) => t.name_de === "Ausstellung"),
      "manualTerm"
    );
    await testDb().event.update({
      where: { id: created.id },
      data: {
        locations: { connect: [{ id: manualLoc.id }] },
        terms: { connect: [{ id: manualTerm.id }] },
      },
    });

    freezeAt(RUN2);
    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", CHANGED()),
        patchEvent(id, { event_titel_de: "DAS KLEINE THEATER (geändert)" })
      )
    );

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.title_de).toBe("DAS KLEINE THEATER (geändert)");
    expect(e.locations.map((l) => l.id)).toEqual([venueLoc.id]);
    expect(e.terms.map((t) => t.id).sort((a, b) => a - b)).toEqual(
      [...feedTermIds].sort((a, b) => a - b)
    );
  });
});
