/**
 * WP3 – berlin.de sync: venues → Locations, categories → event-type terms, venue
 * accessibility → accessibility terms (plan Appendix C: BD-c7–c14).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import {
  dropSection,
  patchEvent,
  pick,
  setCategory,
  setEventCategories,
  setLastMod,
  variant,
} from "../../fixtures/berlin-de/variants";
import {
  asStrings,
  at,
  base,
  eventFor,
  events,
  freezeAt,
  importOwner,
  importRows,
  role,
  sync,
  syncSettled,
  type FeedEvent,
  feedEventId,
} from "./sync-helpers";
import { expectFound } from "../../support/graphql-result";

const setTaxMapping = (json: Record<string, string>) =>
  testDb().setting.update({
    where: { key: "taxMapping" },
    data: { value: { json } },
  });

describe("berlin.de sync – locations and terms", () => {
  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it("BD-c7 venues without a Location: events imported without location, exactly one warning per venue id; a venue with a Location is linked", async () => {
    const feed = base();
    const venueOf = (id: number | string) =>
      feed.events[id].event_veranstaltungsort_id as number;
    const allVenues = [
      ...new Set(
        (Object.values(feed.events) as FeedEvent[]).map(
          (e) => e.event_veranstaltungsort_id as number
        )
      ),
    ];
    // the venue used by most events gets a Location; all others stay unresolved
    const counts = new Map<number, number>();
    for (const e of Object.values(feed.events) as FeedEvent[])
      counts.set(
        e.event_veranstaltungsort_id,
        (counts.get(e.event_veranstaltungsort_id) ?? 0) + 1
      );
    const linkedVenue = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    expect(counts.get(linkedVenue)).toBeGreaterThan(1);
    const missingVenues = allVenues.filter((v) => v !== linkedVenue);
    expect(missingVenues.some((v) => (counts.get(v) ?? 0) > 1)).toBe(true); // the cache is exercised

    const loc = await getFactories().location({ eventLocationId: linkedVenue });
    await sync(feed);

    for (const e of await events()) {
      const venue = venueOf(feedEventId(e));
      expect(e.locations.map((l) => l.id)).toEqual(
        venue === linkedVenue ? [loc.id] : []
      );
    }
    const warnings = asStrings((await importRows())[0].warnings);
    for (const v of missingVenues) {
      expect(
        warnings.filter((w) => w.includes(`Veranstaltungsort ID: ${v},`))
      ).toHaveLength(1);
    }
    expect(
      warnings.filter((w) =>
        w.includes(`Veranstaltungsort ID: ${linkedVenue},`)
      )
    ).toHaveLength(0);
  });

  it("BD-c8 venue accessibility keys matching a term's berlinDeKey link that term; an unmatched key gives a warning", async () => {
    const id = role("venueWithAccessibility");
    const other = role("paid");
    const feed = variant(base(), pick([id, other]));
    const venue =
      feed.veranstaltungsorte[feed.events[id].event_veranstaltungsort_id];
    const keys = Object.keys(venue.barrierefreiheit ?? {});
    expect(keys.length).toBeGreaterThanOrEqual(2);
    const [matched, unmatched] = keys;
    expect(
      feed.veranstaltungsorte[feed.events[other].event_veranstaltungsort_id]
        .barrierefreiheit
    ).toBeUndefined();

    const tax = await getFactories().taxonomy({
      name: "Barrierefreiheit",
      modules: ["event", "location"],
      hasIcons: true,
      terms: [
        { name: "Rollstuhlgerecht (CM)", berlinDeKey: matched },
        { name: "Ohne Schlüssel" },
      ],
    });
    await setTaxMapping({
      eventType: String(getBaseline().eventType.taxonomyId),
      accessibility: String(tax.id),
    });

    await sync(feed);

    const withAcc = expectFound(await eventFor(id), "withAcc");
    expect(withAcc).toBeDefined();
    const accTermIds = withAcc.terms
      .filter((t) => t.taxonomyId === tax.id)
      .map((t) => t.id);
    expect(accTermIds).toEqual([tax.terms[0].id]);
    const plain = expectFound(await eventFor(other), "plain");
    expect(plain).toBeDefined();
    expect(plain.terms.filter((t) => t.taxonomyId === tax.id)).toEqual([]);

    const row = (await importRows())[0];
    const warnings = asStrings(row.warnings);
    const name = feed.barrierefreiheit[unmatched].name;
    expect(
      warnings.filter((w) =>
        w.includes(`Barrierefreiheit Begriff ${name} ID:${unmatched}`)
      )
    ).toHaveLength(1);
    expect(warnings.some((w) => w.includes(`ID:${matched} konnte nicht`))).toBe(
      false
    );
    // the script never creates accessibility terms
    expect(await testDb().term.count({ where: { taxonomyId: tax.id } })).toBe(
      2
    );
  });

  it("BD-c9 a new category creates an ecat- term in the eventType taxonomy; empty EN → warning and EN = DE; empty DE is skipped", async () => {
    const id = role("paid");
    const etTax = getBaseline().eventType.taxonomyId;
    const feed = variant(
      base(),
      pick([id]),
      dropSection("kategorien"),
      setCategory(9001, { DE: "Musik, Konzerte", EN: "Music, Concerts" }),
      setCategory(9002, { DE: "Bildung, Schule", EN: "" }),
      setCategory(9003, { DE: "", EN: "Ghost category" }),
      setCategory(9004, { DE: "   ", EN: "Blank category" }),
      setEventCategories(id, [9001, 9002, 9003, 9004])
    );

    await sync(feed);

    const music = expectFound(
      await testDb().term.findFirst({
        where: { name_de: "Musik, Konzerte" },
      }),
      "music"
    );
    expect(music).toMatchObject({
      taxonomyId: etTax,
      name_en: "Music, Concerts",
      slug_de: "ecat-musik-konzerte",
      slug_en: "ecat-en-music-concerts",
    });
    const school = expectFound(
      await testDb().term.findFirst({
        where: { name_de: "Bildung, Schule" },
      }),
      "school"
    );
    expect(school).toMatchObject({
      taxonomyId: etTax,
      name_en: "Bildung, Schule",
      slug_de: "ecat-bildung-schule",
      slug_en: "ecat-en-bildung-schule",
    });
    expect(
      await testDb().term.count({
        where: { name_en: { in: ["Ghost category", "Blank category"] } },
      })
    ).toBe(0);

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.terms.map((t) => t.id).sort((a, b) => a - b)).toEqual(
      [music.id, school.id].sort((a, b) => a - b)
    );

    const warnings = asStrings((await importRows())[0].warnings);
    expect(
      warnings.filter(
        (w) =>
          w.includes("Fehlende englische Übersetzung") &&
          w.includes("Bildung, Schule")
      )
    ).toHaveLength(1);
    expect(
      warnings.some(
        (w) =>
          w.includes("Fehlende englische Übersetzung") &&
          w.includes("Musik, Konzerte")
      )
    ).toBe(false);
  });

  it("BD-c10 an existing term with the same name_de in the eventType taxonomy is reused; no new term", async () => {
    const id = role("paid");
    const existing = expectFound(
      getBaseline().eventType.terms.find((t) => t.name_de === "Theater"),
      "existing"
    );
    const feed = variant(
      base(),
      pick([id]),
      dropSection("kategorien"),
      setCategory(9010, { DE: "Theater", EN: "Drama" }),
      setEventCategories(id, [9010])
    );
    const termsBefore = await testDb().term.count();

    await sync(feed);

    expect(await testDb().term.count({ where: { name_de: "Theater" } })).toBe(
      1
    );
    expect(await testDb().term.count()).toBe(termsBefore);
    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.terms.map((t) => t.id)).toEqual([existing.id]);
  });

  it("when a term with the same name_de exists only in another taxonomy, a new term is created in the eventType taxonomy and the foreign term is not linked", async () => {
    const id = role("paid");
    const etTax = getBaseline().eventType.taxonomyId;
    const foreign = await getFactories().taxonomy({
      name: "Ortstyp",
      modules: ["location"],
      terms: ["Theater am Ort"],
    });
    const feed = variant(
      base(),
      pick([id]),
      dropSection("kategorien"),
      setCategory(9011, { DE: "Theater am Ort", EN: "Theatre venue" }),
      setEventCategories(id, [9011])
    );

    await sync(feed);

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.terms.map((t) => t.id)).not.toContain(foreign.terms[0].id);
    const own = expectFound(
      await testDb().term.findFirst({
        where: { name_de: "Theater am Ort", taxonomyId: etTax },
      }),
      "own"
    );
    expect(own).not.toBeNull();
    expect(e.terms.map((t) => t.id)).toEqual([own.id]);
  });

  it("BD-c12 an unknown category id is ignored: the event is created with its known terms only, no error", async () => {
    const id = role("paid");
    const feed = variant(
      base(),
      pick([id]),
      setEventCategories(id, [
        ...Object.keys(base().events[id].kategorie_ids),
        987654,
      ])
    );
    expect(feed.kategorien["987654"]).toBeUndefined();

    await sync(feed);

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    const expected = Object.keys(base().events[id].kategorie_ids).map((k) =>
      base().kategorien[k].DE.trim()
    );
    expect(e.terms.map((t) => t.name_de).sort()).toEqual(
      [...new Set(expected)].sort()
    );
    expect(asStrings((await importRows())[0].errors)).toEqual([]);
  });

  it("BD-c13 without taxMapping.eventType the sync fails up front with one message naming the mapping; no event, no term", async () => {
    await setTaxMapping({});
    const ids = [role("paid"), role("multiCategory")];
    const termsBefore = await testDb().term.count();

    const r = await syncSettled(variant(base(), pick(ids)));

    expect(r.outcome).toBe("rejected");
    expect(await events()).toHaveLength(0);
    expect(await testDb().term.count()).toBe(termsBefore);
    const rows = await importRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe(DataImportStatus.ERROR);
    const errors = asStrings(rows[0].errors);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/taxMapping\.eventType/);
  });

  it("when an existing imported event loses all its categories, its category terms are cleared", async () => {
    const id = role("multiCategory");
    await sync(variant(base(), pick([id]), setLastMod("all", at("07:00"))));
    const first = expectFound(await eventFor(id), "first");
    expect(first).toBeDefined();
    expect(first.terms.length).toBeGreaterThan(0);

    freezeAt("09:00");
    await sync(
      variant(
        base(),
        pick([id]),
        setLastMod("all", at("08:30")),
        setEventCategories(id, []),
        patchEvent(id, { event_titel_de: "Ohne Kategorien" })
      )
    );

    const e = expectFound(await eventFor(id), "e");
    expect(e).toBeDefined();
    expect(e.title_de).toBe("Ohne Kategorien"); // the update ran (not skipped)
    expect(e.terms.map((t) => t.name_de)).toEqual([]);
  });
});
