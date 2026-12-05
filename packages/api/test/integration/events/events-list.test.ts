/**
 * WP1 – `events` list query (test plan Appendix A, E1–E11).
 * Visibility (02 §2.2), pagination/sorting/filters (02 §2.5), selection-dependent includes (02 §3.3).
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  EVENTS_INDEX_QUERY,
  EVENTS_WITH_RELATIONS_QUERY,
  EVENT_BY_SLUG_QUERY,
  eventsSearchGQL,
} from "./documents";
import { idsOf } from "./helpers";

const LIST = /* GraphQL */ `
  query events($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) {
    events(where: $where, orderBy: $orderBy, pageIndex: $pageIndex, pageSize: $pageSize) {
      totalCount
      events { id status ownerId title }
    }
  }
`;

describe("events: visibility by role", () => {
  it("E1 anonymous callers see only PUBLISHED events and totalCount matches", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ids: Record<string, number> = {};
    for (const [k, status] of Object.entries({
      draft: PublishStatus.DRAFT,
      review: PublishStatus.FORREVIEW,
      pub1: PublishStatus.PUBLISHED,
      pub2: PublishStatus.PUBLISHED,
      trashed: PublishStatus.TRASHED,
      suggestion: PublishStatus.SUGGESTION,
      imported: PublishStatus.IMPORTED,
    })) {
      ids[k] = (await f.event({ status })).id;
    }

    const res = await api.gql<EventsData>(LIST, {});
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual([ids.pub1, ids.pub2]);
    expect(res.data?.events?.totalCount).toBe(2);
    expect(
      res.data?.events?.events.every(
        (e: { status: number }) => e.status === PublishStatus.PUBLISHED
      )
    ).toBe(true);
  });

  it("E2 a contributor sees only own events, in any status", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const c = base.users.contributor.id;
    const own = [
      (await f.event({ ownerId: c, status: PublishStatus.DRAFT })).id,
      (await f.event({ ownerId: c, status: PublishStatus.FORREVIEW })).id,
      (await f.event({ ownerId: c, status: PublishStatus.PUBLISHED })).id,
      (await f.event({ ownerId: c, status: PublishStatus.TRASHED })).id,
    ];
    await f.event({
      ownerId: base.users.editor.id,
      status: PublishStatus.PUBLISHED,
    });
    await f.event({
      ownerId: base.users.administrator.id,
      status: PublishStatus.DRAFT,
    });

    const contributor = await api.loginAs("contributor");
    const res = await api.gql<EventsData>(
      EVENTS_INDEX_QUERY,
      { pageIndex: 0, pageSize: 30, orderBy: { updatedAt: "desc" } },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual(own);
    expect(res.data?.events?.totalCount).toBe(4);
    expect(
      new Set(
        res.data?.events?.events.map((e: { ownerId: number }) => e.ownerId)
      )
    ).toEqual(new Set([c]));
  });

  it("E3 an editor sees the events of all owners", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const all = [
      (
        await f.event({
          ownerId: base.users.contributor.id,
          status: PublishStatus.DRAFT,
        })
      ).id,
      (
        await f.event({
          ownerId: base.users.editor.id,
          status: PublishStatus.PUBLISHED,
        })
      ).id,
      (
        await f.event({
          ownerId: base.users.administrator.id,
          status: PublishStatus.FORREVIEW,
        })
      ).id,
    ];

    const editor = await api.loginAs("editor");
    const res = await api.gql<EventsData>(
      EVENTS_INDEX_QUERY,
      { pageIndex: 0, pageSize: 30, orderBy: { updatedAt: "desc" } },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual(all);
    expect(res.data?.events?.totalCount).toBe(3);
  });

  it("E4 a user-role token gets the published events like an anonymous caller", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.event({ status: PublishStatus.DRAFT });
    const pub = (await f.event({ status: PublishStatus.PUBLISHED })).id;
    const user = await api.loginAs("user");
    const res = await api.gql<EventsData>(LIST, {}, { as: user });
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual([pub]);
  });

  it("E5 an anonymous `where: { status: 1 }` still returns only PUBLISHED events", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.event({ status: PublishStatus.DRAFT });
    const pub = (await f.event({ status: PublishStatus.PUBLISHED })).id;

    const res = await api.gql<EventsData>(LIST, {
      where: { status: PublishStatus.DRAFT },
    });
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual([pub]);
    expect(res.data?.events?.totalCount).toBe(1);
  });
});

describe("events: pagination, sorting, filters", () => {
  it("E6 pageIndex/pageSize return the right slice; totalCount is the full count", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ids: number[] = [];
    for (let i = 0; i < 5; i += 1) ids.push((await f.event()).id);

    const res = await api.gql<EventsData>(LIST, {
      orderBy: { id: "asc" },
      pageIndex: 1,
      pageSize: 2,
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.events?.events.map((e: { id: number }) => e.id)).toEqual([
      ids[2],
      ids[3],
    ]);
    expect(res.data?.events?.totalCount).toBe(5);

    const last = await api.gql<EventsData>(LIST, {
      orderBy: { id: "asc" },
      pageIndex: 2,
      pageSize: 2,
    });
    expect(last.data?.events?.events.map((e: { id: number }) => e.id)).toEqual([
      ids[4],
    ]);
    expect(last.data?.events?.totalCount).toBe(5);
  });

  it("E7 orderBy title_de asc sorts by the German title", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.event({ title: { de: "Bravo", en: "Zulu" } });
    await f.event({ title: { de: "Charlie", en: "Alpha" } });
    await f.event({ title: { de: "Alpha", en: "Yankee" } });

    const asc = await api.gql<EventsData>(LIST, {
      orderBy: { title_de: "asc" },
    });
    expect(asc.errors).toBeUndefined();
    expect(
      asc.data?.events?.events.map((e: { title: { de: string } }) => e.title.de)
    ).toEqual(["Alpha", "Bravo", "Charlie"]);

    const desc = await api.gql<EventsData>(LIST, {
      orderBy: { title_de: "desc" },
    });
    expect(
      desc.data?.events?.events.map(
        (e: { title: { de: string } }) => e.title.de
      )
    ).toEqual(["Charlie", "Bravo", "Alpha"]);
  });

  it("E8 admin filter (AND of fullText contains insensitive, status in, terms some id in) returns only matching rows", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const [konzert, theater, ausstellung] = getBaseline().eventType.terms.map(
      (t) => t.id
    );
    const a = (
      await f.event({
        title: "Jazz Abend",
        status: PublishStatus.PUBLISHED,
        termIds: [konzert],
      })
    ).id;
    const b = (
      await f.event({
        title: "JAZZ Matinee",
        status: PublishStatus.DRAFT,
        termIds: [theater],
      })
    ).id;
    await f.event({
      title: "Jazz Archiv",
      status: PublishStatus.TRASHED,
      termIds: [konzert],
    });
    await f.event({
      title: "Jazz ohne Kategorie",
      status: PublishStatus.PUBLISHED,
    });
    await f.event({
      title: "Rock Abend",
      status: PublishStatus.PUBLISHED,
      termIds: [konzert],
    });
    await f.event({
      title: "Jazz Fotografie",
      status: PublishStatus.PUBLISHED,
      termIds: [ausstellung],
    });

    // shape of admin-table-utils.ts#adminTableCreateQueryVariables (keyword, status filter, tax filter in OR mode)
    const where = {
      AND: [
        { fullText: { contains: "jazz", mode: "insensitive" } },
        { status: { in: [PublishStatus.DRAFT, PublishStatus.PUBLISHED] } },
        { terms: { some: { id: { in: [konzert, theater] } } } },
      ],
    };
    const editor = await api.loginAs("editor");
    const res = await api.gql<EventsData>(
      EVENTS_INDEX_QUERY,
      { where, orderBy: { updatedAt: "desc" }, pageIndex: 0, pageSize: 30 },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual([a, b]);
    expect(res.data?.events?.totalCount).toBe(2);
  });

  it("E9 terms some id equals per term (AND mode) returns only events with all terms", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const [konzert, theater, ausstellung] = getBaseline().eventType.terms.map(
      (t) => t.id
    );
    const both = (await f.event({ termIds: [konzert, theater] })).id;
    await f.event({ termIds: [konzert] });
    await f.event({ termIds: [theater] });
    const all3 = (await f.event({ termIds: [konzert, theater, ausstellung] }))
      .id;
    await f.event();

    const where = {
      AND: [konzert, theater].map((id) => ({
        terms: { some: { id: { equals: id } } },
      })),
    };
    const editor = await api.loginAs("editor");
    const res = await api.gql<EventsData>(
      EVENTS_INDEX_QUERY,
      { where, pageIndex: 0, pageSize: 30 },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual([both, all3]);
    expect(res.data?.events?.totalCount).toBe(2);
  });

  it("E10 only totalCount selected gives the count without items; only events selected gives items without totalCount", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ids = [(await f.event()).id, (await f.event()).id];

    const countOnly = await api.gql<EventsData>(
      "query { events { totalCount } }"
    );
    expect(countOnly.errors).toBeUndefined();
    expect(countOnly.data?.events).toEqual({ totalCount: 2 });

    const itemsOnly = await api.gql<EventsData>(
      'query { events(orderBy: { id: "asc" }) { events { id } } }'
    );
    expect(itemsOnly.errors).toBeUndefined();
    expect(
      itemsOnly.data?.events?.events.map((e: { id: number }) => e.id)
    ).toEqual(ids);
    // totalCount is not computed (resolver returns undefined); GraphQL only shows what was selected
    expect(itemsOnly.data?.events).not.toHaveProperty("totalCount");

    // eventsSearchGQL (core) selects both: count and items agree
    const both = await api.gql<EventsData>(eventsSearchGQL, { where: {} });
    expect(both.data?.events?.totalCount).toBe(2);
    expect(idsOf(both.data?.events?.events)).toEqual(ids);
  });

  it("E10 totalCount 0 returns an empty item list", async () => {
    const api = await startTestApi();
    await getFactories().event({ status: PublishStatus.DRAFT });
    const res = await api.gql<EventsData>(LIST, {});
    expect(res.errors).toBeUndefined();
    expect(res.data?.events).toEqual({ totalCount: 0, events: [] });
  });
});

describe("events: relations", () => {
  it("E11 dates are ascending, terms + primaryTerms and locations populated; anonymous sees only published locations", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const [konzert, theater] = getBaseline().eventType.terms;
    const pubLoc = (
      await f.location({
        title: "Offener Ort",
        status: PublishStatus.PUBLISHED,
      })
    ).id;
    const draftLoc = (
      await f.location({ title: "Entwurf Ort", status: PublishStatus.DRAFT })
    ).id;
    const ev = await f.event({
      status: PublishStatus.PUBLISHED,
      // created out of order, so row ids do not follow the date order
      dates: [
        { day: "2030-05-03" },
        { day: "2030-05-01" },
        { day: "2030-05-02" },
      ],
      termIds: [konzert.id, theater.id],
      primaryTermIds: [konzert.id],
      locationIds: [pubLoc, draftLoc],
    });

    const anon = await api.gql<EventsData>(EVENTS_WITH_RELATIONS_QUERY, {
      where: { id: ev.id },
    });
    expect(anon.errors).toBeUndefined();
    const e = anon.data?.events?.events?.[0];
    const days = (e?.dates ?? []).map((d: { date: string }) =>
      new Date(d.date).getTime()
    );
    expect(days).toHaveLength(3);
    expect([...days].sort((x, y) => x - y)).toEqual(days);
    expect(idsOf(e?.terms)).toEqual([konzert.id, theater.id]);
    expect(
      e?.terms?.find((t: { id: number }) => t.id === konzert.id)?.name
    ).toEqual({
      de: "Konzert",
      en: "Concert",
    });
    expect(idsOf(e?.primaryTerms)).toEqual([konzert.id]);
    expect(idsOf(e?.locations)).toEqual([pubLoc]);
    expect(e?.locations?.[0]?.title).toEqual({
      de: "Offener Ort",
      en: "Offener Ort",
    });

    const editor = await api.loginAs("editor");
    const ed = await api.gql<EventsData>(
      EVENTS_WITH_RELATIONS_QUERY,
      { where: { id: ev.id } },
      { as: editor }
    );
    expect(ed.errors).toBeUndefined();
    expect(idsOf(ed.data?.events?.events?.[0]?.locations)).toEqual([
      pubLoc,
      draftLoc,
    ]);
  });
});

/** Berlin calendar day of today, shifted by `offset` days, as "YYYY-MM-DD". */
const berlinDay = (offset = 0): string => {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(new Date());
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
};

const WEBSITE_WHERE = () => ({
  dates: { some: { date: { lt: `${berlinDay(100)}T00:00:00.000Z` } } },
});

describe("events: the public list leaves out past events", () => {
  const seed = async () => {
    const f = getFactories();
    const published = PublishStatus.PUBLISHED;
    const past = await f.event({
      status: published,
      dates: [{ day: berlinDay(-1) }],
    });
    const today = await f.event({
      status: published,
      dates: [{ day: berlinDay(0) }],
    });
    const mixed = await f.event({
      status: published,
      dates: [{ day: berlinDay(-5) }, { day: berlinDay(5) }],
    });
    const undated = await f.event({ status: published, dates: [] });
    return {
      past: past.id,
      today: today.id,
      mixed: mixed.id,
      undated: undated.id,
    };
  };

  it("anonymous callers get events whose last day is not over, and totalCount agrees", async () => {
    const api = await startTestApi();
    const ids = await seed();

    const res = await api.gql<EventsData>(LIST, {});
    expect(res.errors).toBeUndefined();
    const rows = idsOf(res.data?.events?.events);
    expect(new Set(rows)).toEqual(new Set([ids.today, ids.mixed]));
    expect(res.data?.events?.totalCount).toBe(rows.length);
  });

  it("the website's date bound does not bring a past event back", async () => {
    const api = await startTestApi();
    const ids = await seed();

    const res = await api.gql<EventsData>(LIST, { where: WEBSITE_WHERE() });
    expect(res.errors).toBeUndefined();
    const rows = idsOf(res.data?.events?.events);
    expect(new Set(rows)).toEqual(new Set([ids.today, ids.mixed]));
    expect(res.data?.events?.totalCount).toBe(rows.length);
  });

  it("a public where cannot widen the list to a past event", async () => {
    const api = await startTestApi();
    const ids = await seed();

    for (const where of [
      { OR: [{ id: ids.past }, { id: ids.today }] },
      { lastEventDate: { lt: new Date().toISOString() } },
      { AND: { id: ids.past } },
    ]) {
      const res = await api.gql<EventsData>(LIST, { where });
      expect(res.errors, JSON.stringify(where)).toBeUndefined();
      expect(
        idsOf(res.data?.events?.events),
        JSON.stringify(where)
      ).not.toContain(ids.past);
    }
  });

  it.each([5, true])(
    "a public where that is no object (%s) is still refused",
    async (where) => {
      const api = await startTestApi();
      await seed();

      const res = await api.gql<EventsData>(LIST, { where });
      expect({
        message: res.errors?.[0]?.message,
        code: res.errors?.[0]?.extensions?.code,
      }).toEqual({ message: "Invalid where input", code: "BAD_USER_INPUT" });
    }
  );

  it("an editor still lists the past event", async () => {
    const api = await startTestApi();
    const ids = await seed();

    const editor = await api.loginAs("editor");
    const res = await api.gql<EventsData>(LIST, {}, { as: editor });
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual(
      expect.arrayContaining([ids.past, ids.today, ids.mixed, ids.undated])
    );
    expect(res.data?.events?.totalCount).toBe(4);
  });

  it("event(slug) of a past event still answers it to an anonymous caller", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const past = await f.event({
      status: PublishStatus.PUBLISHED,
      slug: { de: "vergangen", en: "past" },
      dates: [{ day: berlinDay(-1) }],
    });

    const res = await api.gql<EventsData>(EVENT_BY_SLUG_QUERY, {
      slug: "vergangen",
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.event?.id).toBe(past.id);
  });

  it("an event whose last date is today at 00:00 Berlin is listed, one instant earlier is not", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const today = await f.event({
      status: PublishStatus.PUBLISHED,
      dates: [{ day: berlinDay(0) }],
    });
    const before = await f.event({
      status: PublishStatus.PUBLISHED,
      dates: [{ day: berlinDay(0) }],
    });
    const boundary = (
      await testDb().event.findUniqueOrThrow({
        where: { id: today.id },
      })
    ).lastEventDate as Date;
    await testDb().event.update({
      where: { id: before.id },
      data: { lastEventDate: new Date(boundary.getTime() - 1) },
    });

    const res = await api.gql<EventsData>(LIST, {});
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.events?.events)).toEqual([today.id]);
    expect(res.data?.events?.totalCount).toBe(1);
  });
});
