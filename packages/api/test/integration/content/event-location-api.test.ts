/**
 * Characterisation of the event and location API (`events`, `event`, `eventCreate/Update/Delete`,
 * `eventSuggestion`, `locations`, `locationIds`, `location`, `locationCreate/Update/Delete`)
 * through GraphQL (the public location `suggestion` is covered by
 * `test/integration/locations/location-suggestion.test.ts`): what each field answers with every output field selected, who is
 * refused and with what, and that a refused caller changes nothing (join tables included).
 * Written against the Nexus schema and kept unchanged across the move to Pothos: the answers must
 * not change.
 */
import type { ListData, OneData } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { berlin, freezeDate, useTimeZone } from "../../support/time";
import {
  createPayload as eventCreatePayload,
  dateRow,
  updatePayload as eventUpdatePayload,
} from "../events/documents";
import { formStateOf as eventFormStateOf } from "../events/helpers";
import {
  createPayload as locationCreatePayload,
  formStateOf as locationFormStateOf,
  updatePayload as locationUpdatePayload,
} from "../locations/documents";

// the first call of a file decides the site config: a page size of 2 for every test of this file
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];
const REFRESH = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];

const EVENT_FIELDS = `id title slug description metaDesc ownerId status meta socialMedia isFree ticketFee isImported address organiser
  firstEventDate lastEventDate createdAt updatedAt
  dates { id date begin end createdAt updatedAt }
  terms { id name }
  primaryTerms { id name }
  locations { id title }
  heroImage { id }`;
const LOCATION_FIELDS = `id title slug description metaDesc offers accessibilityInformation ownerId status visibleFrom visibleFromTime
  visibleUntil visibleUntilTime address contactInfo geoCodingInfo socialMedia meta eventLocationId agency lat lng createdAt updatedAt
  heroImage { id }
  images { id }
  terms { id name }
  primaryTerms { id name }
  events { id title }`;

const EVENTS = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  events(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { totalCount events { ${EVENT_FIELDS} } }
}`;
const EVENT = `query ($id: Int, $slug: String) { event(id: $id, slug: $slug) { ${EVENT_FIELDS} } }`;
const LOCATIONS = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  locations(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { totalCount locations { ${LOCATION_FIELDS} } }
}`;
const LOCATION_IDS =
  "query ($where: JSON) { locationIds(where: $where) { ids } }";
const LOCATION = `query ($id: Int, $slug: String) { location(id: $id, slug: $slug) { ${LOCATION_FIELDS} } }`;

const EVENT_CREATE =
  "mutation ($data: EventUpsertInput!) { eventCreate(data: $data) { id title slug status isFree ticketFee address organiser } }";
const EVENT_UPDATE =
  "mutation ($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id title slug status } }";
const EVENT_DELETE = "mutation ($id: Int!) { eventDelete(id: $id) { result } }";
const EVENT_SUGGESTION =
  "mutation ($data: EventSuggestionInput!) { eventSuggestion(data: $data) { id status ownerId title } }";
const LOCATION_CREATE =
  "mutation ($data: LocationUpsertInput!) { locationCreate(data: $data) { id title slug status lat lng } }";
const LOCATION_UPDATE =
  "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id title slug status } }";
const LOCATION_DELETE =
  "mutation ($id: Int!) { locationDelete(id: $id) { result } }";

/** Every row of the module's tables and of all implicit join tables (names start with an underscore). */
const snapshot = async () => {
  const db = testDb();
  const joins = await db.$queryRaw<{ table_name: string }[]>`
    select table_name from information_schema.tables where table_schema = current_schema() and table_name like '\\_%' escape '\\' order by table_name`;
  const out: Record<string, unknown> = {
    events: await db.event.findMany({ orderBy: { id: "asc" } }),
    eventDates: await db.eventDate.findMany({ orderBy: { id: "asc" } }),
    locations: await db.location.findMany({ orderBy: { id: "asc" } }),
  };
  for (const { table_name } of joins)
    out[table_name] = await db.$queryRawUnsafe(
      `select to_jsonb(t) as r from "${table_name}" t order by 1`
    );
  return out;
};

describe("reading events", () => {
  it("events answers the page with every event field, translated JSON, dates, terms and locations", async () => {
    const api = await startApi();
    const f = getFactories();
    const base = getBaseline();
    const loc = await f.location({ title: "Ort" });
    const [term] = base.eventType.terms;
    const ev = await f.event({
      title: { de: "Konzert", en: "Concert" },
      description: { de: "Beschreibung", en: "Description" },
      metaDesc: { de: "Meta", en: "Meta en" },
      dates: [{ day: "2030-06-01" }, { day: "2030-06-02" }],
      termIds: [term.id],
      primaryTermIds: [term.id],
      locationIds: [loc.id],
      heroImage: true,
      isFree: true,
      isImported: true,
      meta: { note: "x" },
      address: "Hof 1",
      organiser: "Verein",
    });
    await testDb().event.update({
      where: { id: ev.id },
      data: { ticketFee: "5 EUR", socialMedia: { website: "https://e.org" } },
    });

    const res = await api.gql(EVENTS, { where: { id: ev.id } });
    const resData =
      expectData<
        ListData<
          "events",
          {
            dates: {
              id: number;
              date: string;
              begin: string;
              end: string;
              createdAt: unknown;
              updatedAt: unknown;
            }[];
          }
        >
      >(res);

    expect(res.errors).toBeUndefined();
    expect(resData.events.totalCount).toBe(1);
    const [row] = resData.events.events;
    expect(row).toMatchObject({
      id: ev.id,
      title: { de: "Konzert", en: "Concert" },
      description: { de: "Beschreibung", en: "Description" },
      metaDesc: { de: "Meta", en: "Meta en" },
      status: PublishStatus.PUBLISHED,
      isFree: true,
      isImported: true,
      ticketFee: "5 EUR",
      socialMedia: { website: "https://e.org" },
      meta: { note: "x" },
      address: "Hof 1",
      organiser: "Verein",
      terms: [{ id: term.id, name: expect.any(Object) }],
      primaryTerms: [{ id: term.id }],
      locations: [{ id: loc.id, title: { de: "Ort" } }],
    });
    expect(row.slug).toEqual({
      de: expect.any(String),
      en: expect.any(String),
    });
    expect(row.dates).toHaveLength(2);
    const dates = [...row.dates].sort(
      (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date)
    );
    expect(dates.map((d: { id: number }) => d.id)).toEqual(
      (
        await testDb().eventDate.findMany({
          where: { eventId: ev.id },
          orderBy: { date: "asc" },
        })
      ).map((d) => d.id)
    );
    expect(
      dates.map((d: { date: string; begin: string; end: string }) => [
        d.date,
        d.begin,
        d.end,
      ])
    ).toEqual(
      ["2030-06-01", "2030-06-02"].map((day) => [
        berlin(`${day} 00:00`).toISOString(),
        berlin(`${day} 10:00`).toISOString(),
        berlin(`${day} 18:00`).toISOString(),
      ])
    );
    // the table has no timestamps for a date: the type answers those of its event
    expect(
      dates.map((d: { createdAt: unknown; updatedAt: unknown }) => [
        d.createdAt,
        d.updatedAt,
      ])
    ).toEqual([
      [expect.any(String), expect.any(String)],
      [expect.any(String), expect.any(String)],
    ]);
    // the list and the single read both include the hero image
    const stored = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(stored?.heroImageId).toEqual(expect.any(Number));
    expect(row.heroImage).toEqual({ id: stored?.heroImageId });
    const single = await api.gql(EVENT, { id: ev.id });
    const singleData = expectData<OneData<"event">>(single);
    expect(single.errors).toBeUndefined();
    expect(singleData.event.heroImage).toEqual({ id: stored?.heroImageId });
    expect(typeof row.firstEventDate).toBe("string");
    expect(typeof row.lastEventDate).toBe("string");
    expect(typeof row.createdAt).toBe("string");
    expect(Object.keys(row)).toEqual(
      EVENT_FIELDS.replace(/\{[^}]*\}/g, "")
        .split(/\s+/)
        .filter(Boolean)
    );
  });

  it("events pages, orders, and without pageSize uses the configured page size", async () => {
    const api = await startApi();
    const f = getFactories();
    for (let i = 0; i < 3; i += 1) await f.event({});

    const all = await api.gql("query { events { totalCount events { id } } }");
    const allData = expectData<ListData<"events">>(all);
    expect(all.errors).toBeUndefined();
    expect(allData.events.totalCount).toBe(3);
    expect(allData.events.events).toHaveLength(2);

    const second = await api.gql(EVENTS, {
      pageIndex: 1,
      pageSize: 2,
      orderBy: { id: "asc" },
    });
    const secondData = expectData<ListData<"events">>(second);
    expect(secondData.events.events).toHaveLength(1);

    const none = await api.gql(EVENTS, { where: { id: 999999 } });
    const noneData = expectData<ListData<"events">>(none);
    expect(noneData.events).toEqual({ totalCount: 0, events: [] });
  });

  it("event answers by id and by slug with every field", async () => {
    const api = await startApi();
    const ev = await getFactories().event({ title: "Solo", dates: 1 });

    const byId = await api.gql(EVENT, { id: ev.id });
    const byIdData =
      expectData<OneData<"event", { slug: { de: string } }>>(byId);
    expect(byId.errors).toBeUndefined();
    expect(byIdData.event).toMatchObject({
      id: ev.id,
      title: { de: "Solo", en: "Solo" },
      status: PublishStatus.PUBLISHED,
    });
    const bySlug = await api.gql(EVENT, { slug: byIdData.event.slug.de });
    const bySlugData = expectData<OneData<"event">>(bySlug);
    expect(bySlug.errors).toBeUndefined();
    expect(bySlugData.event).toEqual(byIdData.event);
  });

  it("the contact data in meta is kept for a contributor and left out for the public", async () => {
    const api = await startApi();
    const contributor = await api.loginAs("contributor");
    const ev = await getFactories().event({
      ownerId: contributor.user.id,
      meta: { suggestionSubmitters: "A", suggestionComments: "c", keep: 1 },
    });

    const anon = await api.gql("query ($id: Int) { event(id: $id) { meta } }", {
      id: ev.id,
    });
    const anonData = expectData<OneData<"event">>(anon);
    const own = await api.gql(
      "query ($id: Int) { event(id: $id) { meta } }",
      { id: ev.id },
      { as: contributor }
    );
    const ownData = expectData<OneData<"event">>(own);

    expect(anon.errors).toBeUndefined();
    expect(anonData.event.meta).toEqual({ keep: 1 });
    expect(own.errors).toBeUndefined();
    expect(ownData.event.meta).toEqual({
      suggestionSubmitters: "A",
      suggestionComments: "c",
      keep: 1,
    });
  });

  it("anonymous and a logged-in caller without permissions may call the read fields, a refresh-only caller is told to refresh", async () => {
    const api = await startApi();
    const ev = await getFactories().event({});
    const user = await api.loginAs("user");
    const editor = await api.loginAs("editor");
    const docs = [
      { name: "events", doc: "query { events { totalCount } }" },
      { name: "event", doc: `query { event(id: ${ev.id}) { id } }` },
    ];

    for (const c of docs) {
      expect(
        (await api.gql(c.doc)).errors,
        `${c.name} anonymous`
      ).toBeUndefined();
      expect(
        (await api.gql(c.doc, {}, { as: user })).errors,
        `${c.name} user`
      ).toBeUndefined();
      const refresh = await api.gql(
        c.doc,
        {},
        { cookie: editor.refreshCookie }
      );
      expect(refresh.errors, `${c.name} refresh`).toEqual(REFRESH);
      expect(
        Object.values(refresh.data ?? {}).every((v) => v === null),
        `${c.name} refresh`
      ).toBe(true);
    }
  });
});

describe("reading locations", () => {
  it("locations answers the page with every location field", async () => {
    const api = await startApi();
    const f = getFactories();
    const base = getBaseline();
    const [term] = base.eventType.terms;
    const loc = await f.location({
      title: "Galerie",
      description: { de: "Beschr", en: "Descr" },
      lat: 52.5,
      lng: 13.4,
      heroImage: true,
      images: 2,
      terms: [term.id],
      primaryTerms: [term.id],
      address: { street1: "Weg", city: "Berlin" },
      contactInfo: { email1: "a@b.de" },
      socialMedia: { website: "https://x.org" },
    });
    const ev = await f.event({ locationIds: [loc.id] });

    const res = await api.gql(LOCATIONS, { where: { id: loc.id } });
    const resData = expectData<ListData<"locations">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.locations.totalCount).toBe(1);
    const [row] = resData.locations.locations;
    expect(row).toMatchObject({
      id: loc.id,
      title: { de: "Galerie", en: "Galerie" },
      description: { de: "Beschr", en: "Descr" },
      status: PublishStatus.PUBLISHED,
      lat: 52.5,
      lng: 13.4,
      address: { street1: "Weg", city: "Berlin" },
      contactInfo: { email1: "a@b.de" },
      socialMedia: { website: "https://x.org" },
      terms: [{ id: term.id }],
      primaryTerms: [{ id: term.id }],
    });
    expect(row.heroImage).toEqual({ id: loc.heroImage?.id });
    // a list does not include the gallery images and events of a location; the single read does
    expect(row.images).toBeNull();
    expect(row.events).toBeNull();
    const single = await api.gql(LOCATION, { id: loc.id });
    const singleData =
      expectData<OneData<"location", { images: { id: number }[] }>>(single);
    expect(single.errors).toBeUndefined();
    expect(singleData.location.heroImage).toEqual({ id: loc.heroImage?.id });
    expect(
      singleData.location.images.map((i: { id: number }) => i.id).sort()
    ).toEqual(loc.images.map((i) => i.id).sort());
    expect(singleData.location.events).toEqual([
      { id: ev.id, title: expect.any(Object) },
    ]);
    expect(Object.keys(row)).toEqual(
      LOCATION_FIELDS.replace(/\{[^}]*\}/g, "")
        .split(/\s+/)
        .filter(Boolean)
    );
  });

  it("location meta is answered to a contributor and hidden from the public", async () => {
    const api = await startApi();
    const contributor = await api.loginAs("contributor");
    const loc = await getFactories().location({ ownerId: contributor.user.id });
    await testDb().location.update({
      where: { id: loc.id },
      data: { meta: { secret: 1 } },
    });

    const anon = await api.gql(
      "query ($id: Int) { location(id: $id) { meta } }",
      { id: loc.id }
    );
    const anonData = expectData<OneData<"location">>(anon);
    const own = await api.gql(
      "query ($id: Int) { location(id: $id) { meta } }",
      { id: loc.id },
      { as: contributor }
    );
    const ownData = expectData<OneData<"location">>(own);

    expect(anonData.location.meta).toBeNull();
    expect(ownData.location.meta).toEqual({ secret: 1 });
  });

  it("locations pages and uses the configured page size; locationIds lists the ids; location answers by id and slug", async () => {
    const api = await startApi();
    const f = getFactories();
    const a = await f.location({});
    const b = await f.location({});
    const c = await f.location({});

    const page = await api.gql(
      "query { locations { totalCount locations { id } } }"
    );
    const pageData = expectData<ListData<"locations">>(page);
    expect(pageData.locations.totalCount).toBe(3);
    expect(pageData.locations.locations).toHaveLength(2);

    const ids = await api.gql(LOCATION_IDS, {});
    const idsData = expectData<{ locationIds: { ids: number[] } }>(ids);
    expect(ids.errors).toBeUndefined();
    expect(
      [...idsData.locationIds.ids].sort((x: number, y: number) => x - y)
    ).toEqual([a.id, b.id, c.id]);
    const none = await api.gql(LOCATION_IDS, { where: { id: 999999 } });
    const noneData = expectData<{ locationIds: { ids: number[] } }>(none);
    expect(noneData.locationIds).toEqual({ ids: [] });

    const byId = await api.gql(LOCATION, { id: a.id });
    const byIdData =
      expectData<OneData<"location", { slug: { de: string } }>>(byId);
    const bySlug = await api.gql(LOCATION, {
      slug: byIdData.location.slug.de,
    });
    const bySlugData = expectData<OneData<"location">>(bySlug);
    expect(bySlugData.location).toEqual(byIdData.location);
  });

  it("anonymous and a logged-in caller without permissions may call the read fields, a refresh-only caller is told to refresh", async () => {
    const api = await startApi();
    const loc = await getFactories().location({});
    const user = await api.loginAs("user");
    const editor = await api.loginAs("editor");
    const docs = [
      { name: "locations", doc: "query { locations { totalCount } }" },
      { name: "locationIds", doc: "query { locationIds { ids } }" },
      { name: "location", doc: `query { location(id: ${loc.id}) { id } }` },
    ];

    for (const c of docs) {
      expect(
        (await api.gql(c.doc)).errors,
        `${c.name} anonymous`
      ).toBeUndefined();
      expect(
        (await api.gql(c.doc, {}, { as: user })).errors,
        `${c.name} user`
      ).toBeUndefined();
      const refresh = await api.gql(
        c.doc,
        {},
        { cookie: editor.refreshCookie }
      );
      expect(refresh.errors, `${c.name} refresh`).toEqual(REFRESH);
      expect(
        Object.values(refresh.data ?? {}).every((v) => v === null),
        `${c.name} refresh`
      ).toBe(true);
    }
  });
});

describe("an event on the morning of its last day (Europe/Berlin)", () => {
  useTimeZone("Europe/Berlin");

  it("a location still lists its event on the last day of the event", async () => {
    const api = await startApi();
    const f = getFactories();
    const loc = await f.location();
    const ev = await f.event({
      dates: [{ day: "2030-04-01", begin: "20:00", end: "23:00" }],
      locationIds: [loc.id],
    });
    freezeDate(berlin("2030-04-01 08:00"));

    const res = await api.gql(LOCATION, { id: loc.id });
    const resData = expectData<OneData<"location">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.location.events).toEqual([
      { id: ev.id, title: expect.any(Object) },
    ]);
  });
});

describe("writing events and locations (editor)", () => {
  it("eventCreate stores the event and answers it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const data = eventCreatePayload({
      ownerId: editor.user.id,
      title: { de: "Neu", en: "New" },
      slugDe: "neu",
      address: "Weg 1",
      organiser: "Ich",
      dates: [dateRow(berlin, "2030-08-01")],
    });

    const res = await api.gql(EVENT_CREATE, { data }, { as: editor });
    const resData = expectData<OneData<"eventCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.eventCreate).toMatchObject({
      title: { de: "Neu", en: "New" },
      slug: { de: "neu", en: "neu-en" },
      status: PublishStatus.DRAFT,
      isFree: false,
      address: "Weg 1",
      organiser: "Ich",
    });
    const row = await testDb().event.findUnique({
      where: { id: resData.eventCreate.id },
      include: { dates: true },
    });
    expect(row).toMatchObject({ title_de: "Neu", ownerId: editor.user.id });
    expect(row?.dates).toHaveLength(1);
  });

  it("eventUpdate changes the event and answers it; eventDelete removes it and answers result true", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const ev = await getFactories().event({ dates: 1 });

    const upd = await api.gql(
      EVENT_UPDATE,
      {
        id: ev.id,
        data: eventUpdatePayload({
          ...(await eventFormStateOf(ev.id)),
          title: { de: "Geändert", en: "Changed" },
        }),
      },
      { as: editor }
    );
    const updData = expectData<OneData<"eventUpdate">>(upd);
    expect(upd.errors).toBeUndefined();
    expect(updData.eventUpdate).toMatchObject({
      id: ev.id,
      title: { de: "Geändert", en: "Changed" },
    });
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.title_de
    ).toBe("Geändert");

    const del = await api.gql(EVENT_DELETE, { id: ev.id }, { as: editor });
    const delData = expectData<OneData<"eventDelete">>(del);
    expect(del.errors).toBeUndefined();
    expect(delData.eventDelete).toEqual({ result: true });
    expect(
      await testDb().event.findUnique({ where: { id: ev.id } })
    ).toBeNull();
  });

  it("locationCreate stores the location and answers it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const data = locationCreatePayload({
      ownerId: editor.user.id,
      title: { de: "Neu", en: "New" },
      slug: { de: "neu-ort", en: "new-place" },
      lat: 52.5,
      lng: 13.4,
    });

    const res = await api.gql(LOCATION_CREATE, { data }, { as: editor });
    const resData = expectData<OneData<"locationCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.locationCreate).toMatchObject({
      title: { de: "Neu", en: "New" },
      slug: { de: "neu-ort", en: "new-place" },
      status: PublishStatus.DRAFT,
      lat: 52.5,
      lng: 13.4,
    });
    expect(
      await testDb().location.findUnique({
        where: { id: resData.locationCreate.id },
      })
    ).toMatchObject({ title_de: "Neu", ownerId: editor.user.id });
  });

  it("locationUpdate changes the location and answers it; locationDelete removes it and answers result true", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const loc = await getFactories().location({});

    const upd = await api.gql(
      LOCATION_UPDATE,
      {
        id: loc.id,
        data: locationUpdatePayload({
          ...(await locationFormStateOf(loc.id)),
          title: { de: "Geändert", en: "Changed" },
        }),
      },
      { as: editor }
    );
    const updData = expectData<OneData<"locationUpdate">>(upd);
    expect(upd.errors).toBeUndefined();
    expect(updData.locationUpdate).toMatchObject({
      id: loc.id,
      title: { de: "Geändert", en: "Changed" },
    });

    const del = await api.gql(LOCATION_DELETE, { id: loc.id }, { as: editor });
    const delData = expectData<OneData<"locationDelete">>(del);
    expect(del.errors).toBeUndefined();
    expect(delData.locationDelete).toEqual({ result: true });
    expect(
      await testDb().location.findUnique({ where: { id: loc.id } })
    ).toBeNull();
  });
});

describe("public suggestions", () => {
  it("eventSuggestion needs no login and answers the stored row through the Location type", async () => {
    const api = await startApi();
    const owner = await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const [term] = getBaseline().eventType.terms;

    const res = await api.gql(EVENT_SUGGESTION, {
      data: {
        title: { de: "Hofkonzert", en: "Courtyard concert" },
        slug: { de: "hofkonzert", en: "courtyard-concert" },
        description: { de: "<p>V</p>", en: "<p>S</p>" },
        fullAddress: {
          street1: "Hof",
          houseNumber: "1",
          postCode: "10999",
          city: "Berlin",
        },
        organiser: "N",
        isFree: true,
        ticketFee: "",
        terms: { connect: [{ id: term.id }] },
        dates: { create: [dateRow(berlin, "2030-07-01", "17:00", "19:00")] },
      },
    });
    const resData = expectData<OneData<"eventSuggestion">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.eventSuggestion).toMatchObject({
      status: PublishStatus.SUGGESTION,
      ownerId: owner.id,
      title: { de: "Hofkonzert", en: "Courtyard concert" },
    });
  });
});

describe("refusals of the writes", () => {
  const cases = (ev: number, loc: number, ownerId: number) => [
    {
      name: "eventCreate",
      doc: EVENT_CREATE,
      vars: { data: eventCreatePayload({ ownerId }) },
    },
    {
      name: "eventUpdate",
      doc: EVENT_UPDATE,
      vars: { id: ev, data: eventCreatePayload({ ownerId }) },
    },
    { name: "eventDelete", doc: EVENT_DELETE, vars: { id: ev } },
    {
      name: "locationCreate",
      doc: LOCATION_CREATE,
      vars: {
        data: locationCreatePayload({
          ownerId,
          title: { de: "X" },
          slug: { de: "x" },
        }),
      },
    },
    {
      name: "locationUpdate",
      doc: LOCATION_UPDATE,
      vars: {
        id: loc,
        data: locationCreatePayload({
          ownerId,
          title: { de: "X" },
          slug: { de: "x" },
        }),
      },
    },
    { name: "locationDelete", doc: LOCATION_DELETE, vars: { id: loc } },
  ];

  it.each(["anonymous", "user"] as const)(
    "%s is refused every write with Access Denied / FORBIDDEN and nothing is written",
    async (caller) => {
      const api = await startApi();
      const f = getFactories();
      const ev = await f.event({
        dates: 1,
        termIds: [getBaseline().eventType.terms[0].id],
      });
      const loc = await f.location({
        terms: [getBaseline().eventType.terms[0].id],
      });
      const session =
        caller === "anonymous" ? undefined : await api.loginAs("user");
      const before = await snapshot();

      for (const c of cases(
        ev.id,
        loc.id,
        getBaseline().users.contributor.id
      )) {
        const res = await api.gql(
          c.doc,
          c.vars,
          session ? { as: session } : {}
        );
        expect(res.errors, c.name).toEqual(FORBIDDEN);
        expect(res.data ?? null, c.name).toBeNull();
      }

      expect(await snapshot()).toEqual(before);
    }
  );

  it("a caller with only a refresh cookie is told to refresh (UNAUTHENTICATED) on every write and nothing is written", async () => {
    const api = await startApi();
    const f = getFactories();
    const ev = await f.event({
      dates: 1,
      termIds: [getBaseline().eventType.terms[0].id],
    });
    const loc = await f.location({
      terms: [getBaseline().eventType.terms[0].id],
    });
    const session = await api.loginAs("editor");
    const before = await snapshot();

    for (const c of cases(ev.id, loc.id, session.user.id)) {
      const res = await api.gql(c.doc, c.vars, {
        cookie: session.refreshCookie,
      });
      expect(res.errors, c.name).toEqual(REFRESH);
      expect(res.data ?? null, c.name).toBeNull();
    }

    expect(await snapshot()).toEqual(before);
  });
});
