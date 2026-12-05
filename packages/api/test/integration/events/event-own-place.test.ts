/**
 * The own place of an event: `hasOwnPlace`, a point (`lat`, `lng`) and place terms. The API refuses an
 * own place that is switched on without a full address and a point, keeps everything stored when it is
 * switched off, and takes place terms only from the taxonomies mapped for places.
 */
import { expectData } from "../../support/graphql-result";
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { PublishStatus } from "@culturemap/core";
import { startTestApi, type Session, type TestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  EVENT_SUGGESTION_MUTATION,
  createPayload,
  eventCreateMutationGQL,
  eventUpdateMutationGQL,
  updatePayload,
} from "./documents";
import { formStateOf } from "./helpers";

const FULL = {
  street1: "Parkweg",
  houseNumber: "7",
  postCode: "10115",
  city: "Berlin",
};
const POINT = { lat: 52.52, lng: 13.405 };
const DIRECTIONS = "Vom Tor links, dann die Treppe hinauf";

const READ_QUERY = /* GraphQL */ `
  query event($id: Int) {
    event(id: $id) {
      id
      hasOwnPlace
      lat
      lng
      directions
      fullAddress
      placeTerms { id taxonomyId }
    }
  }
`;

const LIST_QUERY = /* GraphQL */ `
  query events($where: JSON) {
    events(where: $where) {
      events {
        id
        hasOwnPlace
        lat
        lng
        placeTerms { id }
      }
    }
  }
`;

const setTaxMapping = (json: Record<string, string>) =>
  testDb().setting.update({
    where: { key: "taxMapping" },
    data: { value: { json } },
  });

/** one taxonomy with a term for each of the three place keys, mapped in `taxMapping` */
const mapPlaceTaxonomies = async () => {
  const f = getFactories();
  const institution = await f.taxonomy({
    name: "Institution",
    modules: ["event"],
    terms: ["Museum"],
  });
  const organisation = await f.taxonomy({
    name: "Organisation",
    modules: ["event"],
    terms: ["Verein"],
  });
  const audience = await f.taxonomy({
    name: "Zielgruppe",
    modules: ["event"],
    terms: ["Kinder"],
  });
  await setTaxMapping({
    eventType: String(getBaseline().eventType.taxonomyId),
    typeOfInstitution: String(institution.id),
    typeOfOrganisation: String(organisation.id),
    targetAudience: String(audience.id),
  });
  return {
    institution: institution.terms[0].id,
    organisation: organisation.terms[0].id,
    audience: audience.terms[0].id,
  };
};

const ownPlace = (over: Record<string, unknown> = {}) => ({
  hasOwnPlace: true,
  fullAddress: { ...FULL },
  ...POINT,
  directions: DIRECTIONS,
  ...over,
});

const setup = async () => {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  return { api, editor };
};

const create = async (
  api: TestApi,
  editor: Session,
  slugDe: string,
  extra: Record<string, unknown>
) =>
  api.gql<EventsData>(
    eventCreateMutationGQL,
    {
      data: { ...createPayload({ ownerId: editor.user.id, slugDe }), ...extra },
    },
    { as: editor }
  );

/** an event of the editor, optionally with stored values, and the form state an admin sends back */
const storedEvent = async (
  editor: Session,
  data: Record<string, unknown> = {}
) => {
  const event = await getFactories().event({
    ownerId: editor.user.id,
    status: PublishStatus.DRAFT,
  });
  if (Object.keys(data).length)
    await testDb().event.update({ where: { id: event.id }, data });
  return event;
};

const update = async (
  api: TestApi,
  editor: Session,
  id: number,
  extra: Record<string, unknown>
) =>
  api.gql<EventsData>(
    eventUpdateMutationGQL,
    {
      id,
      data: { ...updatePayload((await formStateOf(id)) as never), ...extra },
    },
    { as: editor }
  );

const row = (id: number) =>
  testDb().event.findUnique({ where: { id }, include: { placeTerms: true } });

describe("event own place", () => {
  it("eventCreate stores an own place with point, directions and place terms, a read answers them", async () => {
    const { api, editor } = await setup();
    const terms = await mapPlaceTaxonomies();

    const res = await create(api, editor, "eigener-ort", {
      ...ownPlace(),
      placeTerms: {
        connect: [{ id: terms.institution }, { id: terms.audience }],
      },
    });
    expect(res.errors).toBeUndefined();
    const id = expectData<EventsData>(res).eventCreate.id;

    const stored = await row(id);
    expect(stored).toMatchObject({
      hasOwnPlace: true,
      lat: POINT.lat,
      lng: POINT.lng,
      directions: DIRECTIONS,
      fullAddress: FULL,
    });
    expect(stored?.placeTerms.map((t) => t.id).sort()).toEqual(
      [terms.institution, terms.audience].sort()
    );

    const read = await api.gql<EventsData>(READ_QUERY, { id }, { as: editor });
    expect(read.errors).toBeUndefined();
    expect(expectData<EventsData>(read).event).toMatchObject({
      hasOwnPlace: true,
      lat: POINT.lat,
      lng: POINT.lng,
      fullAddress: FULL,
    });
    expect(
      expectData<EventsData>(read)
        .event.placeTerms.map((t: { id: number }) => t.id)
        .sort()
    ).toEqual([terms.institution, terms.audience].sort());

    const list = await api.gql<EventsData>(
      LIST_QUERY,
      { where: { id: id } },
      { as: editor }
    );
    expect(list.errors).toBeUndefined();
    const item = expectData<EventsData>(list).events.events.find(
      (e: { id: number }) => e.id === id
    );
    expect(item).toMatchObject({ hasOwnPlace: true, lat: POINT.lat });
    expect(item?.placeTerms).toHaveLength(2);
  });

  it("an event without an own place reads hasOwnPlace false and no point", async () => {
    const { api, editor } = await setup();
    const event = await storedEvent(editor);

    const read = await api.gql<EventsData>(
      READ_QUERY,
      { id: event.id },
      { as: editor }
    );
    expect(read.errors).toBeUndefined();
    expect(expectData<EventsData>(read).event).toMatchObject({
      hasOwnPlace: false,
      lat: null,
      lng: null,
    });
    expect(expectData<EventsData>(read).event.placeTerms).toEqual([]);
  });

  it("eventUpdate sets an own place on a stored event", async () => {
    const { api, editor } = await setup();
    const event = await storedEvent(editor);

    const res = await update(api, editor, event.id, ownPlace());
    expect(res.errors).toBeUndefined();
    expect(await row(event.id)).toMatchObject({
      hasOwnPlace: true,
      lat: POINT.lat,
      lng: POINT.lng,
      fullAddress: FULL,
    });
  });

  describe.each([["eventCreate"], ["eventUpdate"]])(
    "%s refuses",
    (mutation) => {
      /** sends `extra` over a valid own place; an update starts from a stored, valid one */
      const send = async (extra: Record<string, unknown>) => {
        const { api, editor } = await setup();
        if (mutation === "eventCreate") {
          const res = await create(api, editor, "refused", {
            ...ownPlace(),
            ...extra,
          });
          return { res, before: null, after: null, editor };
        }
        const event = await storedEvent(editor, {
          hasOwnPlace: true,
          fullAddress: FULL,
          ...POINT,
        });
        const before = await row(event.id);
        const res = await update(api, editor, event.id, extra);
        return { res, before, after: await row(event.id), editor };
      };

      const expectRefused = async (
        r: Awaited<ReturnType<typeof send>>,
        field: string
      ) => {
        expect(r.res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
        expect(r.res.errors?.[0]?.message).toBe(`Invalid ${field} input`);
        if (mutation === "eventCreate")
          expect(
            await testDb().event.count({ where: { slug_de: "refused" } })
          ).toBe(0);
        else expect(r.after).toEqual(r.before);
      };

      it.each([
        [
          "street1 missing",
          { fullAddress: { ...FULL, street1: undefined } },
          "fullAddress",
        ],
        [
          "street1 blank",
          { fullAddress: { ...FULL, street1: "  " } },
          "fullAddress",
        ],
        [
          "houseNumber empty",
          { fullAddress: { ...FULL, houseNumber: "" } },
          "fullAddress",
        ],
        [
          "postCode blank",
          { fullAddress: { ...FULL, postCode: " " } },
          "fullAddress",
        ],
        ["city empty", { fullAddress: { ...FULL, city: "" } }, "fullAddress"],
        ["an empty address", { fullAddress: {} }, "fullAddress"],
        ["a null address", { fullAddress: null }, "fullAddress"],
        ["lat null", { lat: null }, "lat"],
        ["lng null", { lng: null }, "lng"],
      ])("an own place with %s", async (_name, extra, field) => {
        await expectRefused(await send(extra), field);
      });

      it.each([
        ["lat 90.0001", { lat: 90.0001 }, "lat"],
        ["lat -90.0001", { lat: -90.0001 }, "lat"],
        ["lng 180.0001", { lng: 180.0001 }, "lng"],
        ["lng -180.0001", { lng: -180.0001 }, "lng"],
      ])("%s", async (_name, extra, field) => {
        await expectRefused(await send(extra), field);
      });

      it.each([
        ["lat 90", { lat: 90 }],
        ["lat -90", { lat: -90 }],
        ["lng 180", { lng: 180 }],
        ["lng -180", { lng: -180 }],
      ])("accepts %s", async (_name, extra) => {
        const r = await send(extra);
        expect(r.res.errors).toBeUndefined();
      });

      it.each([
        ["lat 90.0001", { lat: 90.0001 }, "lat"],
        ["lng -180.0001", { lng: -180.0001 }, "lng"],
      ])("%s also while the own place is off", async (_name, extra, field) => {
        await expectRefused(
          await send({ hasOwnPlace: false, ...extra }),
          field
        );
      });
    }
  );

  it("an event without an own place needs no address and no point", async () => {
    const { api, editor } = await setup();

    const created = await create(api, editor, "ohne-ort", {
      hasOwnPlace: false,
    });
    expect(created.errors).toBeUndefined();
    expect(
      await row(expectData<EventsData>(created).eventCreate.id)
    ).toMatchObject({
      hasOwnPlace: false,
      lat: null,
      lng: null,
    });

    const event = await storedEvent(editor);
    const res = await update(api, editor, event.id, { hasOwnPlace: false });
    expect(res.errors).toBeUndefined();
  });

  it("an update that only switches on, with the place stored earlier, is accepted", async () => {
    const { api, editor } = await setup();
    const event = await storedEvent(editor, {
      hasOwnPlace: false,
      fullAddress: FULL,
      ...POINT,
    });

    const res = await update(api, editor, event.id, { hasOwnPlace: true });
    expect(res.errors).toBeUndefined();
    expect((await row(event.id))?.hasOwnPlace).toBe(true);
  });

  it("an update that switches on with nothing stored is refused, the row stays", async () => {
    const { api, editor } = await setup();
    const event = await storedEvent(editor);
    const before = await row(event.id);

    const res = await update(api, editor, event.id, { hasOwnPlace: true });
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(await row(event.id)).toEqual(before);
  });

  it("an update that switches on with an address but no point is refused", async () => {
    const { api, editor } = await setup();
    const event = await storedEvent(editor, { fullAddress: FULL });

    const res = await update(api, editor, event.id, { hasOwnPlace: true });
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
  });

  it("switching off clears nothing, switching on again without resending is accepted", async () => {
    const { api, editor } = await setup();
    const terms = await mapPlaceTaxonomies();
    const created = await create(api, editor, "an-aus-an", {
      ...ownPlace(),
      placeTerms: { connect: [{ id: terms.organisation }] },
    });
    expect(created.errors).toBeUndefined();
    const id = expectData<EventsData>(created).eventCreate.id;

    const off = await update(api, editor, id, { hasOwnPlace: false });
    expect(off.errors).toBeUndefined();
    expect(await row(id)).toMatchObject({
      hasOwnPlace: false,
      lat: POINT.lat,
      lng: POINT.lng,
      directions: DIRECTIONS,
      fullAddress: FULL,
    });
    expect((await row(id))?.placeTerms.map((t) => t.id)).toEqual([
      terms.organisation,
    ]);
    const readOff = await api.gql<EventsData>(
      READ_QUERY,
      { id },
      { as: editor }
    );
    expect(expectData<EventsData>(readOff).event).toMatchObject({
      hasOwnPlace: false,
      lat: POINT.lat,
      lng: POINT.lng,
      directions: DIRECTIONS,
    });
    expect(expectData<EventsData>(readOff).event.placeTerms).toHaveLength(1);

    const on = await update(api, editor, id, { hasOwnPlace: true });
    expect(on.errors).toBeUndefined();
    const readOn = await api.gql<EventsData>(
      READ_QUERY,
      { id },
      { as: editor }
    );
    expect(expectData<EventsData>(readOn).event).toMatchObject({
      hasOwnPlace: true,
      lat: POINT.lat,
      lng: POINT.lng,
      fullAddress: FULL,
    });
    expect(
      expectData<EventsData>(readOn).event.placeTerms.map(
        (t: { id: number }) => t.id
      )
    ).toEqual([terms.organisation]);
  });

  it("hasOwnPlace null keeps the stored value, on create the default", async () => {
    const { api, editor } = await setup();
    const event = await storedEvent(editor, {
      hasOwnPlace: true,
      fullAddress: FULL,
      ...POINT,
    });

    const res = await update(api, editor, event.id, { hasOwnPlace: null });
    expect(res.errors).toBeUndefined();
    expect((await row(event.id))?.hasOwnPlace).toBe(true);

    const created = await create(api, editor, "null-schalter", {
      hasOwnPlace: null,
    });
    expect(created.errors).toBeUndefined();
    expect(
      (await row(expectData<EventsData>(created).eventCreate.id))?.hasOwnPlace
    ).toBe(false);
  });

  describe("place terms", () => {
    it.each([
      ["typeOfInstitution", "institution"],
      ["typeOfOrganisation", "organisation"],
      ["targetAudience", "audience"],
    ] as const)(
      "a %s term is accepted by connect and by set",
      async (_key, name) => {
        const { api, editor } = await setup();
        const terms = await mapPlaceTaxonomies();
        const event = await storedEvent(editor);

        const connected = await update(api, editor, event.id, {
          placeTerms: { connect: [{ id: terms[name] }] },
        });
        expect(connected.errors).toBeUndefined();
        expect((await row(event.id))?.placeTerms.map((t) => t.id)).toEqual([
          terms[name],
        ]);

        await testDb().event.update({
          where: { id: event.id },
          data: { placeTerms: { set: [] } },
        });
        const set = await update(api, editor, event.id, {
          placeTerms: { set: [{ id: terms[name] }] },
        });
        expect(set.errors).toBeUndefined();
        expect((await row(event.id))?.placeTerms.map((t) => t.id)).toEqual([
          terms[name],
        ]);
      }
    );

    it("an eventType term is refused", async () => {
      const { api, editor } = await setup();
      await mapPlaceTaxonomies();
      const event = await storedEvent(editor);
      const [eventTerm] = getBaseline().eventType.terms;

      const res = await update(api, editor, event.id, {
        placeTerms: { connect: [{ id: eventTerm.id }] },
      });
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid placeTerms input");
      expect((await row(event.id))?.placeTerms).toEqual([]);
    });

    it("an unknown term id is refused", async () => {
      const { api, editor } = await setup();
      await mapPlaceTaxonomies();

      const res = await create(api, editor, "refused", {
        placeTerms: { connect: [{ id: 2147483000 }] },
      });
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid placeTerms input");
      expect(
        await testDb().event.count({ where: { slug_de: "refused" } })
      ).toBe(0);
    });

    it("any term is refused while taxMapping lacks the three keys, one key mapped lets only its terms in", async () => {
      const { api, editor } = await setup();
      const f = getFactories();
      const tax = await f.taxonomy({
        name: "Institution",
        modules: ["event"],
        terms: ["Museum"],
      });
      const other = await f.taxonomy({
        name: "Zielgruppe",
        modules: ["event"],
        terms: ["Kinder"],
      });
      const event = await storedEvent(editor);
      const connect = (id: number) => ({ placeTerms: { connect: [{ id }] } });

      const unmapped = await update(
        api,
        editor,
        event.id,
        connect(tax.terms[0].id)
      );
      expect(unmapped.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");

      await setTaxMapping({
        eventType: String(getBaseline().eventType.taxonomyId),
        typeOfInstitution: String(tax.id),
      });
      const mapped = await update(
        api,
        editor,
        event.id,
        connect(tax.terms[0].id)
      );
      expect(mapped.errors).toBeUndefined();
      const notMapped = await update(
        api,
        editor,
        event.id,
        connect(other.terms[0].id)
      );
      expect(notMapped.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    });

    it("a mapping that is not a whole number maps nothing", async () => {
      const { api, editor } = await setup();
      const tax = await getFactories().taxonomy({
        name: "Institution",
        modules: ["event"],
        terms: ["Museum"],
      });
      await setTaxMapping({ typeOfInstitution: `${tax.id}abc` });
      const event = await storedEvent(editor);

      const res = await update(api, editor, event.id, {
        placeTerms: { connect: [{ id: tax.terms[0].id }] },
      });
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid placeTerms input");
    });

    it("a mapping stored as a number or as text works", async () => {
      const { api, editor } = await setup();
      const tax = await getFactories().taxonomy({
        name: "Institution",
        modules: ["event"],
        terms: ["Museum"],
      });
      await testDb().setting.update({
        where: { key: "taxMapping" },
        data: { value: { json: { typeOfInstitution: tax.id } } },
      });
      const event = await storedEvent(editor);

      const res = await update(api, editor, event.id, {
        placeTerms: { connect: [{ id: tax.terms[0].id }] },
      });
      expect(res.errors).toBeUndefined();
    });

    it("disconnect of a stored term is accepted without any mapping", async () => {
      const { api, editor } = await setup();
      const terms = await mapPlaceTaxonomies();
      const event = await storedEvent(editor, {
        placeTerms: { connect: [{ id: terms.institution }] },
      });
      await setTaxMapping({
        eventType: String(getBaseline().eventType.taxonomyId),
      });

      const res = await update(api, editor, event.id, {
        placeTerms: { disconnect: [{ id: terms.institution }] },
      });
      expect(res.errors).toBeUndefined();
      expect((await row(event.id))?.placeTerms).toEqual([]);
    });

    it("a term already stored is not checked again: set keeps it after taxMapping changed, a new mapped term is accepted", async () => {
      const { api, editor } = await setup();
      const terms = await mapPlaceTaxonomies();
      const event = await storedEvent(editor, {
        placeTerms: { connect: [{ id: terms.institution }] },
      });
      // the institution taxonomy is no longer mapped, the audience one is
      const tax = await testDb().term.findUnique({
        where: { id: terms.audience },
      });
      await setTaxMapping({
        eventType: String(getBaseline().eventType.taxonomyId),
        targetAudience: String(tax?.taxonomyId),
      });

      const kept = await update(api, editor, event.id, {
        placeTerms: {
          set: [{ id: terms.institution }, { id: terms.audience }],
        },
      });
      expect(kept.errors).toBeUndefined();
      expect((await row(event.id))?.placeTerms.map((t) => t.id).sort()).toEqual(
        [terms.institution, terms.audience].sort()
      );

      // an unrelated save keeps working too
      const unrelated = await update(api, editor, event.id, {
        organiser: "Neuer Veranstalter",
      });
      expect(unrelated.errors).toBeUndefined();

      // a connect of an unmapped term is refused
      await testDb().event.update({
        where: { id: event.id },
        data: { placeTerms: { set: [] } },
      });
      const refused = await update(api, editor, event.id, {
        placeTerms: { connect: [{ id: terms.institution }] },
      });
      expect(refused.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    });

    it("a place term the shape does not allow is refused", async () => {
      const { api, editor } = await setup();
      await mapPlaceTaxonomies();

      const res = await create(api, editor, "refused", {
        placeTerms: { create: [{ name_de: "x" }] },
      });
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid placeTerms input");
    });
  });

  it("eventSuggestion does not take hasOwnPlace, lat, lng or placeTerms", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const terms = await mapPlaceTaxonomies();

    for (const extra of [
      { hasOwnPlace: true },
      { lat: 1 },
      { lng: 1 },
      { placeTerms: { connect: [{ id: terms.institution }] } },
    ]) {
      const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
        data: {
          title: { de: "Vorschlag", en: "Suggestion" },
          slug: { de: "vorschlag", en: "suggestion" },
          description: { de: "<p>V</p>", en: "<p>S</p>" },
          fullAddress: { ...FULL },
          organiser: "Nachbarschaft",
          isFree: true,
          ticketFee: "",
          ...extra,
        },
      });
      expect(res.errors?.[0]?.message).toMatch(
        new RegExp(`not to include unknown field "${Object.keys(extra)[0]}"`)
      );
    }
    expect(
      await testDb().event.count({ where: { slug_de: "vorschlag" } })
    ).toBe(0);
  });
});
