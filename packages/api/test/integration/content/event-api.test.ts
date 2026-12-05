/**
 * Event API parts not covered by the events/ tests: date matching on update,
 * inline JSON literals and the multilingual mapping, declared types and nested
 * fields of the event queries.
 * Payloads use the Update.tsx shape from events/documents.ts.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { apiModule, holdCall } from "../../support/interleave";
import { eventUpdateMutationGQL, updatePayload } from "../events/documents";
import { formStateOf } from "../events/helpers";
import { expectFound } from "../../support/graphql-result";

const sortedDateIds = async (eventId: number) =>
  (
    await testDb().eventDate.findMany({
      where: { eventId },
      select: { id: true },
    })
  )
    .map((d) => d.id)
    .sort((a, b) => a - b);

describe("eventUpdate: matching sent dates with stored dates", () => {
  it("dates sent back unchanged with numeric ids keep their rows", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ dates: 2 });
    const editor = await api.loginAs("editor");
    const before = await sortedDateIds(ev.id);

    const res = await api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data: updatePayload(await formStateOf(ev.id)) },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(await sortedDateIds(ev.id)).toEqual(before);
  });

  it("a kept date sent with a string id keeps its row (ids match regardless of number or string)", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ dates: 2 });
    const editor = await api.loginAs("editor");
    const before = await sortedDateIds(ev.id);
    const form = await formStateOf(ev.id);
    const data = updatePayload(form);
    data.dates = expectFound(form.dates, "form.dates").map((d) => ({
      ...d,
      id: String(d.id),
    }));

    const res = await api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(await sortedDateIds(ev.id)).toEqual(before);
  });

  it("dates sent back unchanged are not rewritten (only changed dates are updated)", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ dates: 2 });
    const editor = await api.loginAs("editor");
    const eventDao =
      await apiModule<typeof import("../../../src/dao/event")>("dao/event");
    const hold = holdCall(eventDao.daoEvent, "update");

    const pending = api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data: updatePayload(await formStateOf(ev.id)) },
      { as: editor }
    );
    // the arguments of the data layer's update: ability, id, data
    const [, , data] = (await hold.reached) as [
      unknown,
      number,
      { dates?: { update?: unknown[] } },
    ];
    const args = { data };
    hold.release();
    const res = await pending;
    await hold.settled;
    expect(res.errors).toBeUndefined();
    expect(args.data.dates?.update ?? []).toEqual([]);
  });
});

describe("multilingual JSON inputs", () => {
  it("a title sent as an inline JSON literal is saved like one sent as a variable", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ title: { de: "Alt", en: "Old" } });
    const editor = await api.loginAs("editor");
    const form = await formStateOf(ev.id);
    const { title: _title, ...vars } = updatePayload(form);

    const doc = /* GraphQL */ `
      mutation ($id: Int!, $slug: JSON!, $owner: JSON!, $dates: JSON, $status: Int!) {
        eventUpdate(
          id: $id
          data: {
            title: { de: "Inline Titel", en: "Inline title" }
            slug: $slug
            owner: $owner
            dates: $dates
            status: $status
            isFree: false
            ticketFee: ""
            address: ""
            organiser: ""
          }
        ) {
          id
          title
        }
      }
    `;
    const res = await api.gql(
      doc,
      {
        id: ev.id,
        slug: vars.slug,
        owner: vars.owner,
        dates: vars.dates,
        status: vars.status,
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect({ de: row?.title_de, en: row?.title_en }).toEqual({
      de: "Inline Titel",
      en: "Inline title",
    });
  });

  it("the multilingual mapping leaves a complete input object untouched", async () => {
    const { mapJsonToTranslatedColumns: daoSharedMapJsonToTranslatedColumns } =
      await import("../../../src/translations");
    const input = { title: { de: "Titel", en: "Title" }, isFree: true };
    const copy = structuredClone(input);

    const out = daoSharedMapJsonToTranslatedColumns(input, ["title"]);
    expect(out).toEqual({ title_de: "Titel", title_en: "Title", isFree: true });
    expect(input).toEqual(copy);
  });

  it("the multilingual mapping leaves the caller's input object untouched", async () => {
    const { mapJsonToTranslatedColumns: daoSharedMapJsonToTranslatedColumns } =
      await import("../../../src/translations");
    const input = { title: { de: "", en: "Title" }, isFree: true };
    const copy = structuredClone(input);

    daoSharedMapJsonToTranslatedColumns(input, ["title"]);
    expect(input).toEqual(copy);
  });
});

describe("event queries: declared types and nested fields", () => {
  const typeOf = async (typeName: string) => {
    const api = await startTestApi();
    const res = await api.gql<{ __type?: { fields?: unknown[] } | null }>(
      `query ($name: String!) { __type(name: $name) { fields { name type { name kind ofType { name kind } } } } }`,
      { name: typeName }
    );
    return (res.data?.__type?.fields ?? []) as {
      name: string;
      type: { name: string | null; ofType: { name: string | null } | null };
    }[];
  };

  it("eventSuggestion is declared to return Event", async () => {
    const mutation = await typeOf("Mutation");
    const field = mutation.find((f) => f.name === "eventSuggestion");
    expect(field).toBeDefined();
    expect(field?.type.name ?? field?.type.ofType?.name).toBe("Event");
  });

  it("events returns the heroImage of a listed event", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ heroImage: true });
    const { heroImageId } = expectFound(
      await testDb().event.findUnique({
        where: { id: ev.id },
      }),
      "event"
    );

    const res = await api.gql<{ events?: { events?: unknown[] } | null }>(
      "query { events { events { id heroImage { id } } } }"
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.events?.events).toEqual([
      { id: ev.id, heroImage: { id: heroImageId } },
    ]);
  });

  it("events returns the slug of an event's locations", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location({ title: "Galerie" });
    const ev = await f.event({ locationIds: [loc.id] });
    const { slug_de, slug_en } = expectFound(
      await testDb().location.findUnique({
        where: { id: loc.id },
      }),
      "location"
    );

    const res = await api.gql<{ events?: { events?: unknown[] } | null }>(
      "query { events { events { id locations { id slug } } } }"
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.events?.events).toEqual([
      {
        id: ev.id,
        locations: [{ id: loc.id, slug: { de: slug_de, en: slug_en } }],
      },
    ]);
  });

  it("EventDate timestamp fields, where the type declares them, carry a value", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ dates: 1 });
    const declared = (await typeOf("EventDate"))
      .map((f) => f.name)
      .filter((n) => n === "createdAt" || n === "updatedAt");
    // a type that no longer declares them is fine; a declared field must not be always null
    const res = await api.gql<{
      event?: { dates?: Record<string, unknown>[] } | null;
    }>(
      `query ($id: Int!) { event(id: $id) { dates { id ${declared.join(" ")} } } }`,
      { id: ev.id }
    );
    expect(res.errors).toBeUndefined();
    const date = res.data?.event?.dates?.[0] ?? {};
    for (const name of declared)
      expect({ [name]: date[name] ?? null }).toEqual({
        [name]: expect.any(String),
      });
  });

  it("EventDate timestamps carry a value also on the dates of Location.events", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    await f.event({ locationIds: [loc.id], dates: 1 });

    const res = await api.gql<{
      location?: { events?: { dates?: unknown[] }[] } | null;
    }>(
      `query ($id: Int!) { location(id: $id) { events { dates { createdAt updatedAt } } } }`,
      { id: loc.id }
    );
    expect(res.errors).toBeUndefined();
    const date = res.data?.location?.events?.[0]?.dates?.[0];
    expect(date).toEqual({
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });
});
