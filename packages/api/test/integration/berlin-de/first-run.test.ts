/**
 * WP3 – berlin.de sync, first run of a feed (plan Appendix C: BD-c1, c15–c20, c25, c30).
 * run() in-process against the fixture server; Date frozen at the recorded day 08:00 Berlin.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getBaseline } from "../../support/db";
import { DataImportStatus, PublishStatus } from "../../support/factories";
import { berlin } from "../../support/time";
import {
  addEvent,
  deleteEventField,
  dropSection,
  patchEvent,
  pick,
  termin,
  variant,
} from "../../fixtures/berlin-de/variants";
import { addDays } from "../../support/time";
import {
  DAY,
  asStrings,
  base,
  type FeedEvent,
  eventFor,
  events,
  feedEventId,
  freezeAt,
  importOwner,
  importRows,
  role,
  sync,
} from "./sync-helpers";
import { expectFound } from "../../support/graphql-result";

describe("berlin.de sync – first run", () => {
  let owner: { id: number };

  beforeEach(async () => {
    freezeAt("08:00");
    owner = await importOwner();
  });

  it("BD-c1 base feed: one PUBLISHED event per future-dated feed event, owner, slugs, HTML description, first/last date, DataImport PROCESSED", async () => {
    const feed = base();
    const futureIds = (Object.values(feed.events) as FeedEvent[])
      .filter((e) => Object.values(e.termine).some((t) => t.tag_von >= DAY))
      .map((e) => String(e.event_id));
    expect(futureIds.length).toBeGreaterThan(0);

    const r = await sync(feed);

    expect(r.requests).toHaveLength(1);
    expect(r.requests[0].headers["user-agent"]).toBe("CultureMap 1.0");

    const all = await events();
    expect(all).toHaveLength(futureIds.length);
    expect(all.map((e) => String(feedEventId(e))).sort()).toEqual(
      [...futureIds].sort()
    );
    for (const e of all) {
      expect(e.status).toBe(PublishStatus.PUBLISHED);
      expect(e.ownerId).toBe(owner.id);
      expect(e.isImported).toBe(true);
      const id = feedEventId(e);
      expect(e.slug_de).toMatch(new RegExp(`^veranstaltung-[a-z0-9-]+-${id}$`));
      expect(e.slug_en).toMatch(new RegExp(`^event-[a-z0-9-]+-${id}$`));
      expect(e.dates.length).toBeGreaterThan(0);
    }

    // slug of a recorded title with an umlaut
    const umlaut = expectFound(await eventFor(role("umlautTitle")), "umlaut");
    expect(umlaut).toBeDefined();
    expect(umlaut.title_de).toBe(
      feed.events[role("umlautTitle")].event_titel_de
    );
    expect(umlaut.slug_de).not.toMatch(/[äöüß]/);

    // description: paragraphs as HTML
    const para = expectFound(
      await eventFor(role("paragraphDescription")),
      "para"
    );
    expect(para).toBeDefined();
    expect(para.description_de.startsWith("<p>")).toBe(true);
    expect(para.description_de.endsWith("</p>")).toBe(true);
    expect(para.description_de).toContain("</p><p>");
    expect(para.description_de).not.toMatch(/[\r\n]/);
    const firstParagraph = String(
      feed.events[role("paragraphDescription")].event_beschreibung_de
    ).split(/\r?\n\r?\n/)[0];
    expect(para.description_de.startsWith(`<p>${firstParagraph}</p>`)).toBe(
      true
    );

    // dates of the multi-date event: one EventDate per future termin, first/last date = Berlin midnight
    const multiId = role("multiDate");
    const termine = Object.values(
      (feed.events[multiId] as FeedEvent).termine
    ).filter((t) => t.tag_von >= DAY);
    const days = termine.map((t) => t.tag_von).sort();
    const multi = expectFound(await eventFor(multiId), "multi");
    expect(multi).toBeDefined();
    expect(multi.dates).toHaveLength(termine.length);
    expect(multi.firstEventDate?.toISOString()).toBe(
      berlin(days[0]).toISOString()
    );
    expect(multi.lastEventDate?.toISOString()).toBe(
      berlin(days[days.length - 1]).toISOString()
    );
    expect(multi.dates.map((d) => d.begin.toISOString()).sort()).toEqual(
      termine
        .map((t) =>
          berlin(`${t.tag_von} ${t.uhrzeit_von.slice(0, 5)}`).toISOString()
        )
        .sort()
    );

    const rows = await importRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      title: "Berlin.de Kalender Import",
      type: "event",
      status: DataImportStatus.PROCESSED,
      ownerId: owner.id,
    });
    expect(asStrings(rows[0].errors)).toEqual([]);
  });

  it("isFree is true when event_ist_gratis is 1 (int, as recorded), and fullText contains 'freier eintritt'", async () => {
    const id = role("free");
    const feed = variant(base(), pick([id]));
    expect(feed.events[id].event_ist_gratis).toBe(1);

    await sync(feed);

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.isFree).toBe(true);
    expect(e.fullText).toContain("freier eintritt");
  });

  it('BD-c16 isFree is true when event_ist_gratis is the string "1"', async () => {
    const id = role("free");
    await sync(
      variant(base(), pick([id]), patchEvent(id, { event_ist_gratis: "1" }))
    );

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.isFree).toBe(true);
    expect(e.fullText).toContain("freier eintritt");
  });

  it("BD-c17 empty event_titel_en falls back to the German title; a given EN title is used", async () => {
    const noEn = role("noEnglishTitle");
    const withEn = role("paid");
    const feed = variant(
      base(),
      pick([noEn, withEn]),
      patchEvent(noEn, { event_titel_en: "" }),
      patchEvent(withEn, { event_titel_en: "The Small Theatre" })
    );

    await sync(feed);

    const a = expectFound(await eventFor(noEn), "a");
    expect(a).toBeDefined();
    expect(a.title_en).toBe(feed.events[noEn].event_titel_de);
    expect(a.slug_en).toMatch(new RegExp(`^event-[a-z0-9-]+-${noEn}$`));
    const b = expectFound(await eventFor(withEn), "b");
    expect(b).toBeDefined();
    expect(b.title_en).toBe("The Small Theatre");
    expect(b.slug_en).toBe(`event-the-small-theatre-${withEn}`);
  });

  it("an event without event_beschreibung_en is imported with an empty EN description; the others are unaffected", async () => {
    const missing = role("free");
    const other = role("paid");
    await sync(
      variant(
        base(),
        pick([missing, other]),
        deleteEventField(missing, "event_beschreibung_en")
      )
    );

    expect(await eventFor(other)).toBeDefined();
    const e = expectFound(await eventFor(missing), "e");
    expect(e).toBeDefined();
    expect(e.description_en.replace(/<[^>]*>/g, "")).toBe("");
    expect(asStrings((await importRows())[0].errors)).toEqual([]);
  });

  it("BD-c19 a new event with only past termine is not created and the skip is logged", async () => {
    const keep = role("paid");
    const past = 9000001;
    await sync(
      variant(
        base(),
        pick([keep]),
        addEvent({
          id: past,
          termine: [
            termin({ day: addDays(DAY, -10) }),
            termin({ day: addDays(DAY, -1) }),
          ],
        })
      )
    );

    expect(await eventFor(past)).toBeUndefined();
    expect(await eventFor(keep)).toBeDefined();
    const row = (await importRows())[0];
    expect(
      asStrings(row.log).some(
        (l) =>
          l.includes(`berlin.de ID: ${past}`) &&
          /keine zukünftigen Termine/.test(l)
      )
    ).toBe(true);
    expect(row.status).toBe(DataImportStatus.PROCESSED);
  });

  it("BD-c20 a termin dated today is kept; past termine of the same event are dropped", async () => {
    const id = 9000002;
    await sync(
      variant(
        base(),
        pick([role("paid")]),
        addEvent({
          id,
          termine: [
            termin({ day: addDays(DAY, -1), from: "10:00", to: "11:00" }),
            termin({ day: DAY, from: "18:00", to: "19:00" }),
            termin({ day: addDays(DAY, 1), from: "18:00", to: "19:00" }),
          ],
        })
      )
    );

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.dates.map((d) => d.begin.toISOString())).toEqual([
      berlin(`${DAY} 18:00`).toISOString(),
      berlin(`${addDays(DAY, 1)} 18:00`).toISOString(),
    ]);
    expect(e.firstEventDate?.toISOString()).toBe(berlin(DAY).toISOString());
  });

  it("without a veranstaltungsorte section events are still imported, without location", async () => {
    const ids = [role("free"), role("paid")];
    await sync(variant(base(), pick(ids), dropSection("veranstaltungsorte")));

    const all = await events();
    expect(all.map((e) => String(feedEventId(e))).sort()).toEqual(
      ids.map(String).sort()
    );
    for (const e of all) expect(e.locations).toEqual([]);
  });

  it("BD-c30 with an administrator and an editor both flagged ownsEventImports, the administrator owns the import", async () => {
    // the editor from beforeEach has the lower id; role order (alphabetical) decides, not id
    const admin = await importOwner("administrator");
    expect(admin.id).toBeGreaterThan(owner.id);

    await sync(variant(base(), pick([role("paid")])));

    const e = expectFound(await eventFor(role("paid")), "e");
    expect(e).toBeDefined();
    expect(e.ownerId).toBe(admin.id);
    expect((await importRows())[0].ownerId).toBe(admin.id);
    expect(getBaseline().users.administrator.id).not.toBe(admin.id);
  });
});
