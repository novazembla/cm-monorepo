/**
 * `owner { id firstName lastName }` on Event, Location, Tour and Page: editors and administrators
 * read it on every record, a contributor on their own records, anonymous callers and the role
 * `user` never. The field answers `null` where the caller may not read it, on every path that
 * answers the type: lists, single reads, nested relations and mutation answers.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { berlin } from "../../support/time";
import { makeToken } from "../../support/tokens";
import { updatePayload } from "../events/documents";
import { formStateOf } from "../events/helpers";

const { PUBLISHED } = PublishStatus;
const OWNER = "owner { id firstName lastName }";

type Who = "anonymous" | "user" | "contributor" | "editor" | "administrator";

async function callAs(who: Who) {
  const api = await startTestApi();
  const session = who === "anonymous" ? undefined : await api.loginAs(who);
  const run = (doc: string, variables?: Record<string, unknown>) =>
    api.gql<Answer>(doc, variables, session ? { as: session } : undefined);
  return { api, run };
}

const nameOf = (role: "contributor" | "editor") => {
  const u = getBaseline().users[role];
  return { id: u.id, firstName: u.firstName, lastName: u.lastName };
};

type Answer = {
  events?: { events?: unknown };
  event?: { locations?: unknown } | null;
  locations?: { locations?: unknown };
  location?: { events?: unknown } | null;
  tours?: { tours?: unknown };
  tour?: { tourStops?: unknown } | null;
  pages?: { pages?: unknown };
  page?: unknown;
  tourStopRead?: unknown;
  pageCreate?: { owner?: unknown } | null;
  eventSuggestion?: { id?: unknown; owner?: unknown } | null;
  eventUpdate?: { owner?: unknown } | null;
  locationUpdate?: { owner?: unknown } | null;
  __type?: { fields: { name: string }[] } | null;
};

/** One published record per model, with the document that lists and the one that reads it alone. */
const MODELS = [
  {
    name: "Event",
    seed: (ownerId: number) => getFactories().event({ ownerId }),
    list: `query { events { events { id ${OWNER} } } }`,
    pick: (data: Answer | null | undefined) => data?.events?.events,
    single: `query ($id: Int!) { event(id: $id) { id ${OWNER} } }`,
    one: (data: Answer | null | undefined) => data?.event,
  },
  {
    name: "Location",
    seed: (ownerId: number) => getFactories().location({ ownerId }),
    list: `query { locations { locations { id ${OWNER} } } }`,
    pick: (data: Answer | null | undefined) => data?.locations?.locations,
    single: `query ($id: Int!) { location(id: $id) { id ${OWNER} } }`,
    one: (data: Answer | null | undefined) => data?.location,
  },
  {
    name: "Tour",
    seed: async (ownerId: number) => {
      const f = getFactories();
      const tour = await f.tour({ ownerId });
      const location = await f.location({ ownerId });
      await f.tourStop({ tourId: tour.id, locationId: location.id, ownerId });
      return tour;
    },
    list: `query { tours { tours { id ${OWNER} } } }`,
    pick: (data: Answer | null | undefined) => data?.tours?.tours,
    single: `query ($id: Int!) { tour(id: $id) { id ${OWNER} } }`,
    one: (data: Answer | null | undefined) => data?.tour,
  },
  {
    name: "Page",
    seed: (ownerId: number) => getFactories().page({ ownerId }),
    list: `query { pages { pages { id ${OWNER} } } }`,
    pick: (data: Answer | null | undefined) => data?.pages?.pages,
    single: `query ($id: Int!) { page(id: $id) { id ${OWNER} } }`,
    one: (data: Answer | null | undefined) => data?.page,
  },
] as const;

// A contributor cannot read another user's page or tour on the list or single read, and no
// nested path shows them another user's page, so there is no page case for "another's record";
// A contributor cannot read a stop of another user's tour either (`tourStopRead` answers "Not found"),
// and no other path leads from a location to a tour, so there is no tour case for another's record.
describe.each(MODELS)("$name owner", (model) => {
  const cases: { who: Who; reads: boolean }[] = [
    { who: "anonymous", reads: false },
    { who: "user", reads: false },
    { who: "editor", reads: true },
    { who: "administrator", reads: true },
  ];

  it.each(cases)(
    "$who reads the owner of a published record of a contributor: $reads, in the list and in the single read",
    async ({ who, reads }) => {
      const { run } = await callAs(who);
      const record = await model.seed(getBaseline().users.contributor.id);
      const expected = reads ? nameOf("contributor") : null;

      const list = await run(model.list);
      expect(list.errors).toBeUndefined();
      expect(model.pick(list.data)).toContainEqual({
        id: record.id,
        owner: expected,
      });

      const single = await run(model.single, { id: record.id });
      expect(single.errors).toBeUndefined();
      expect(model.one(single.data)).toEqual({
        id: record.id,
        owner: expected,
      });
    }
  );

  it("a contributor reads the owner of their own record, in the list and in the single read", async () => {
    const { run } = await callAs("contributor");
    const record = await model.seed(getBaseline().users.contributor.id);

    const list = await run(model.list);
    expect(list.errors).toBeUndefined();
    expect(model.pick(list.data)).toEqual([
      { id: record.id, owner: nameOf("contributor") },
    ]);

    const single = await run(model.single, { id: record.id });
    expect(single.errors).toBeUndefined();
    expect(model.one(single.data)).toEqual({
      id: record.id,
      owner: nameOf("contributor"),
    });
  });
});

describe("owner on nested paths", () => {
  /** A published event of the editor at a location of the contributor. */
  async function eventAtLocation() {
    const f = getFactories();
    const base = getBaseline();
    const location = await f.location({ ownerId: base.users.contributor.id });
    const event = await f.event({
      ownerId: base.users.editor.id,
      locationIds: [location.id],
    });
    return { location, event };
  }

  const LOCATION_EVENTS = `query ($id: Int!) { location(id: $id) { id events { id ${OWNER} } } }`;

  it("location { events { owner } } is null for an anonymous caller", async () => {
    const { run } = await callAs("anonymous");
    const { location, event } = await eventAtLocation();

    const res = await run(LOCATION_EVENTS, { id: location.id });

    expect(res.errors).toBeUndefined();
    expect(res.data?.location?.events).toEqual([{ id: event.id, owner: null }]);
  });

  it("location { events { owner } } is null for the role user", async () => {
    const { run } = await callAs("user");
    const { location, event } = await eventAtLocation();

    const res = await run(LOCATION_EVENTS, { id: location.id });

    expect(res.errors).toBeUndefined();
    expect(res.data?.location?.events).toEqual([{ id: event.id, owner: null }]);
  });

  it("location { events { owner } } is null for a contributor on another user's published event", async () => {
    const { run } = await callAs("contributor");
    const { location, event } = await eventAtLocation();

    const res = await run(LOCATION_EVENTS, { id: location.id });

    expect(res.errors).toBeUndefined();
    expect(res.data?.location?.events).toEqual([{ id: event.id, owner: null }]);
  });

  it("location { events { owner } } names the owner for an editor", async () => {
    const { run } = await callAs("editor");
    const { location, event } = await eventAtLocation();

    const res = await run(LOCATION_EVENTS, { id: location.id });

    expect(res.errors).toBeUndefined();
    expect(res.data?.location?.events).toEqual([
      { id: event.id, owner: nameOf("editor") },
    ]);
  });

  it("event { locations { owner } } names the location's owner for an editor and is null for an anonymous caller", async () => {
    const { location, event } = await eventAtLocation();
    const doc = `query ($id: Int!) { event(id: $id) { locations { id ${OWNER} } } }`;

    const editor = await (await callAs("editor")).run(doc, { id: event.id });
    const anonymous = await (await callAs("anonymous")).run(doc, {
      id: event.id,
    });

    expect(editor.data?.event?.locations).toEqual([
      { id: location.id, owner: nameOf("contributor") },
    ]);
    expect(anonymous.errors).toBeUndefined();
    expect(anonymous.data?.event?.locations).toEqual([
      { id: location.id, owner: null },
    ]);
  });

  async function tourWithTwoStops() {
    const f = getFactories();
    const base = getBaseline();
    const own = await f.location({
      ownerId: base.users.contributor.id,
      status: PUBLISHED,
    });
    const foreign = await f.location({
      ownerId: base.users.editor.id,
      status: PUBLISHED,
    });
    const tour = await f.tour({ ownerId: base.users.contributor.id });
    await f.tourStop({
      tourId: tour.id,
      locationId: own.id,
      ownerFromTour: true,
      number: 1,
    });
    await f.tourStop({
      tourId: tour.id,
      locationId: foreign.id,
      ownerFromTour: true,
      number: 2,
    });
    return { tour, own, foreign };
  }

  const STOP_LOCATIONS = `query ($id: Int!) { tour(id: $id) { tourStops { location { id ${OWNER} } } } }`;

  it("a tour stop's location { owner } is null for an anonymous caller", async () => {
    const { run } = await callAs("anonymous");
    const { tour, own, foreign } = await tourWithTwoStops();

    const res = await run(STOP_LOCATIONS, { id: tour.id });

    expect(res.errors).toBeUndefined();
    expect(res.data?.tour?.tourStops).toEqual([
      { location: { id: own.id, owner: null } },
      { location: { id: foreign.id, owner: null } },
    ]);
  });

  it("a tour stop's location { owner } is named for a contributor only where the location is theirs", async () => {
    const { run } = await callAs("contributor");
    const { tour, own, foreign } = await tourWithTwoStops();

    const res = await run(STOP_LOCATIONS, { id: tour.id });

    expect(res.errors).toBeUndefined();
    expect(res.data?.tour?.tourStops).toEqual([
      { location: { id: own.id, owner: nameOf("contributor") } },
      { location: { id: foreign.id, owner: null } },
    ]);
  });

  it("a tour stop's location { owner } and tour { owner } are named for an editor", async () => {
    const { run } = await callAs("editor");
    const { tour, own, foreign } = await tourWithTwoStops();

    const res = await run(
      `query ($id: Int!) { tourStopRead(id: $id) { location { id ${OWNER} } tour { id ${OWNER} } } }`,
      {
        id: (
          await getFactories().tourStop({
            tourId: tour.id,
            locationId: foreign.id,
            ownerFromTour: true,
            number: 3,
          })
        ).id,
      }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.tourStopRead).toEqual({
      location: { id: foreign.id, owner: nameOf("editor") },
      tour: { id: tour.id, owner: nameOf("contributor") },
    });
    expect(own.id).not.toBe(foreign.id);
  });
});

describe("owner for a preview token", () => {
  it("event { owner } is null, although the token belongs to an editor", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const event = await f.event({ ownerId: getBaseline().users.editor.id });
    const token = await makeToken({
      userId: getBaseline().users.editor.id,
      type: "preview",
    });

    const res = await api.gql<Answer>(
      `query ($id: Int!) { event(id: $id) { id ${OWNER} } }`,
      { id: event.id },
      { token }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.event).toEqual({ id: event.id, owner: null });
  });
});

describe("owner in a mutation answer", () => {
  const CREATE = `mutation ($data: PageUpsertInput!) { pageCreate(data: $data) { id ${OWNER} } }`;
  const payload = (ownerId: number) => ({
    title: { de: "Seite", en: "Page" },
    slug: { de: "seite-owner", en: "page-owner" },
    intro: { de: "", en: "" },
    content: { de: "", en: "" },
    owner: { connect: { id: ownerId } },
    status: PublishStatus.DRAFT,
  });

  it("pageCreate answers the contributor's own name to the contributor", async () => {
    const { run } = await callAs("contributor");

    const res = await run(CREATE, {
      data: payload(getBaseline().users.contributor.id),
    });

    expect(res.errors).toBeUndefined();
    expect(res.data?.pageCreate?.owner).toEqual(nameOf("contributor"));
  });

  it("pageCreate answers the owner's name to an editor who creates a page for a contributor", async () => {
    const { run } = await callAs("editor");

    const res = await run(CREATE, {
      data: payload(getBaseline().users.contributor.id),
    });

    expect(res.errors).toBeUndefined();
    expect(res.data?.pageCreate?.owner).toEqual(nameOf("contributor"));
  });

  it("eventSuggestion answers no owner to an anonymous caller", async () => {
    const { run } = await callAs("anonymous");
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const [konzert] = getBaseline().eventType.terms;

    const res = await run(
      `mutation ($data: EventSuggestionInput!) { eventSuggestion(data: $data) { id ${OWNER} } }`,
      {
        data: {
          title: { de: "Hofkonzert", en: "Courtyard concert" },
          slug: { de: "hofkonzert", en: "courtyard-concert" },
          description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
          fullAddress: {
            street1: "Hof",
            houseNumber: "1",
            postCode: "10999",
            city: "Berlin",
          },
          organiser: "Nachbarschaft",
          isFree: true,
          ticketFee: "",
          meta: {},
          terms: { connect: [{ id: konzert.id }] },
          dates: {
            create: [
              {
                date: berlin("2030-07-01 00:00").toISOString(),
                begin: berlin("2030-07-01 17:00").toISOString(),
                end: berlin("2030-07-01 19:00").toISOString(),
              },
            ],
          },
        },
      }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.eventSuggestion?.id).toEqual(expect.any(Number));
    expect(res.data?.eventSuggestion?.owner).toBeNull();
  });

  it("eventUpdate answers the contributor's own name to the contributor", async () => {
    const { run } = await callAs("contributor");
    const ev = await getFactories().event({
      ownerId: getBaseline().users.contributor.id,
      status: PublishStatus.DRAFT,
    });

    const res = await run(
      `mutation ($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id ${OWNER} } }`,
      {
        id: ev.id,
        data: { ...updatePayload(await formStateOf(ev.id)) },
      }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.eventUpdate?.owner).toEqual(nameOf("contributor"));
  });

  it("locationUpdate answers the contributor's own name to the contributor", async () => {
    const { run } = await callAs("contributor");
    const loc = await getFactories().location({
      ownerId: getBaseline().users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const row = await testDb().location.findUniqueOrThrow({
      where: { id: loc.id },
    });

    const res = await run(
      `mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id ${OWNER} } }`,
      {
        id: loc.id,
        data: {
          title: { de: row.title_de, en: row.title_en },
          slug: { de: row.slug_de, en: row.slug_en },
          status: PublishStatus.DRAFT,
          owner: { connect: { id: getBaseline().users.contributor.id } },
        },
      }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.locationUpdate?.owner).toEqual(nameOf("contributor"));
  });
});

describe("the Owner type", () => {
  it("has the name fields only, no email, role or password", async () => {
    const { run } = await callAs("anonymous");

    const res = await run(
      `query { __type(name: "Owner") { fields { name } } }`
    );

    expect(
      res.data?.__type?.fields.map((f: { name: string }) => f.name).sort()
    ).toEqual(["firstName", "id", "lastName"]);
  });
});
