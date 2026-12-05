/**
 * The full address and the directions of an event: `eventCreate`, `eventUpdate` and `eventSuggestion`
 * take them, refuse what does not fit, and a public read of a published event shows them.
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { PublishStatus } from "@culturemap/core";
import { startTestApi, type Session, type TestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { berlin } from "../../support/time";
import {
  EVENT_SUGGESTION_MUTATION,
  createPayload,
  dateRow,
  eventCreateMutationGQL,
  eventUpdateMutationGQL,
  updatePayload,
} from "./documents";
import { formStateOf } from "./helpers";

const FULL = {
  co: "Hinterhaus",
  street1: "Parkweg",
  street2: "Aufgang B",
  houseNumber: "7",
  postCode: "10115",
  city: "Berlin",
};
const DIRECTIONS = "Vom Tor links, dann die Treppe hinauf";

const READ_QUERY = /* GraphQL */ `
  query event($id: Int, $slug: String) {
    event(id: $id, slug: $slug) {
      id
      address
      fullAddress
      directions
    }
  }
`;

/** the payload of the suggestion page, with the address as the page sends it now */
const suggestionData = (over: Record<string, unknown> = {}) => ({
  title: { de: "Hofkonzert", en: "Courtyard concert" },
  slug: { de: "hofkonzert", en: "courtyard-concert" },
  description: { de: "<p>V</p>", en: "<p>S</p>" },
  fullAddress: { ...FULL },
  directions: DIRECTIONS,
  organiser: "Nachbarschaft",
  isFree: true,
  ticketFee: "",
  terms: { connect: [{ id: getBaseline().eventType.terms[0].id }] },
  dates: { create: [dateRow(berlin, "2030-07-01", "17:00", "19:00")] },
  ...over,
});

const withoutAddress = (data: Record<string, unknown>) => {
  const { address: _address, ...rest } = data;
  return rest;
};

describe("event full address and directions", () => {
  it("eventCreate without address stores the event, the free-text address stays empty", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      {
        data: withoutAddress(
          createPayload({ ownerId: editor.user.id, slugDe: "ohne-adresse" })
        ),
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({
      where: { id: res.data?.eventCreate.id },
    });
    expect(row?.address).toBe("");
  });

  it("eventCreate stores a full address and directions, a read answers them", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      {
        data: {
          ...withoutAddress(
            createPayload({ ownerId: editor.user.id, slugDe: "mit-adresse" })
          ),
          fullAddress: FULL,
          directions: DIRECTIONS,
        },
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const id = res.data?.eventCreate.id;

    const row = await testDb().event.findUnique({ where: { id } });
    expect(row?.fullAddress).toEqual(FULL);
    expect(row?.directions).toBe(DIRECTIONS);

    const read = await api.gql<EventsData>(READ_QUERY, { id }, { as: editor });
    expect(read.errors).toBeUndefined();
    expect(read.data?.event.fullAddress).toEqual(FULL);
    expect(read.data?.event.directions).toBe(DIRECTIONS);
  });

  it("eventUpdate without address keeps the stored one, and sets a full address and directions", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const event = await getFactories().event({
      ownerId: editor.user.id,
      status: PublishStatus.DRAFT,
    });
    await testDb().event.update({
      where: { id: event.id },
      data: { address: "Parkweg 7" },
    });
    const form = await formStateOf(event.id);

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: event.id,
        data: {
          ...withoutAddress(updatePayload(form as never)),
          fullAddress: FULL,
          directions: DIRECTIONS,
        },
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({ where: { id: event.id } });
    expect(row?.address).toBe("Parkweg 7");
    expect(row?.fullAddress).toEqual(FULL);
    expect(row?.directions).toBe(DIRECTIONS);
  });

  describe.each([["eventCreate"], ["eventUpdate"]])(
    "%s refuses",
    (mutation) => {
      /** the answer, and the stored event row before and after (an update) */
      const send = async (extra: Record<string, unknown>) => {
        const api = await startTestApi();
        const editor = await api.loginAs("editor");

        if (mutation === "eventCreate") return sendCreate(api, editor, extra);

        const event = await getFactories().event({
          ownerId: editor.user.id,
          status: PublishStatus.DRAFT,
        });
        await testDb().event.update({
          where: { id: event.id },
          data: { fullAddress: FULL, directions: DIRECTIONS },
        });
        const before = await testDb().event.findUnique({
          where: { id: event.id },
        });
        const form = await formStateOf(event.id);
        const res = await api.gql<EventsData>(
          eventUpdateMutationGQL,
          { id: event.id, data: { ...updatePayload(form as never), ...extra } },
          { as: editor }
        );
        const after = await testDb().event.findUnique({
          where: { id: event.id },
        });
        return { res, before, after };
      };
      const sendCreate = async (
        api: TestApi,
        editor: Session,
        extra: Record<string, unknown>
      ) => {
        const res = await api.gql<EventsData>(
          eventCreateMutationGQL,
          {
            data: {
              ...createPayload({ ownerId: editor.user.id, slugDe: "refused" }),
              ...extra,
            },
          },
          { as: editor }
        );
        return { res, before: null, after: null };
      };

      it.each([
        [
          "an unknown key in fullAddress",
          { fullAddress: { ...FULL, country: "DE" } },
        ],
        [
          "a value that is not text",
          { fullAddress: { ...FULL, postCode: 10115 } },
        ],
        ["directions over 2000 characters", { directions: "x".repeat(2001) }],
      ])("%s as BAD_USER_INPUT", async (_name, extra) => {
        const { res, before, after } = await send(extra);
        expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
        if (mutation === "eventCreate")
          expect(
            await testDb().event.count({ where: { slug_de: "refused" } })
          ).toBe(0);
        else expect(after).toEqual(before);
      });

      it("directions of exactly 2000 characters", async () => {
        const { res } = await send({ directions: "x".repeat(2000) });
        expect(res.errors).toBeUndefined();
      });

      it("directions of 2000 visible characters plus tags", async () => {
        const { res } = await send({
          directions: `<p><strong>${"x".repeat(1000)}</strong><br><em>${"y".repeat(998)}</em><a href="https://example.org/a">ab</a></p>`,
        });
        expect(res.errors).toBeUndefined();
      });

      it("directions of 2001 visible characters, however few tags", async () => {
        const { res } = await send({
          directions: `<p><strong>${"x".repeat(1000)}</strong><br><em>${"y".repeat(1001)}</em></p>`,
        });
        expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      });

      it("directions with entities count the characters they show", async () => {
        const { res } = await send({
          directions: `<p>${"&amp;".repeat(2000)}</p>`,
        });
        expect(res.errors).toBeUndefined();
      });
    }
  );

  it("eventCreate with fullAddress null stores the empty address, with directions null no directions", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      {
        data: {
          ...withoutAddress(
            createPayload({ ownerId: editor.user.id, slugDe: "null-adresse" })
          ),
          fullAddress: null,
          directions: null,
        },
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const id = res.data?.eventCreate.id;

    const row = await testDb().event.findUnique({ where: { id } });
    expect(row?.fullAddress).toEqual({});
    expect(row?.directions).toBeNull();

    const read = await api.gql<EventsData>(READ_QUERY, { id }, { as: editor });
    expect(read.data?.event.fullAddress).toEqual({});
  });

  it("eventUpdate with fullAddress null clears the stored address to the empty address, directions null clears the directions", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const event = await getFactories().event({
      ownerId: editor.user.id,
      status: PublishStatus.DRAFT,
    });
    await testDb().event.update({
      where: { id: event.id },
      data: { fullAddress: FULL, directions: DIRECTIONS },
    });
    const form = await formStateOf(event.id);

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: event.id,
        data: {
          ...updatePayload(form as never),
          fullAddress: null,
          directions: null,
        },
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({ where: { id: event.id } });
    expect(row?.fullAddress).toEqual({});
    expect(row?.directions).toBeNull();
  });

  it("eventUpdate without fullAddress and directions, as the admin form sends it, keeps both", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const event = await getFactories().event({
      ownerId: editor.user.id,
      status: PublishStatus.DRAFT,
    });
    await testDb().event.update({
      where: { id: event.id },
      data: { fullAddress: FULL, directions: DIRECTIONS },
    });
    const form = await formStateOf(event.id);

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: event.id, data: updatePayload(form as never) },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({ where: { id: event.id } });
    expect(row?.fullAddress).toEqual(FULL);
    expect(row?.directions).toBe(DIRECTIONS);
  });

  it("eventSuggestion stores a complete full address and directions, the status is SUGGESTION", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData(),
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.eventSuggestion.status).toBe(PublishStatus.SUGGESTION);

    const row = await testDb().event.findUnique({
      where: { id: res.data?.eventSuggestion.id },
    });
    expect(row?.fullAddress).toEqual(FULL);
    expect(row?.directions).toBe(`<p>${DIRECTIONS}</p>`);
  });

  it("eventSuggestion stores the plain-text directions as escaped HTML paragraphs", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData({
        directions:
          "Take the <script>alert(1)</script> U2 & \"walk\" 'left'\nthen the stairs\r\n\r\nRing >2 times\n\n\n\nDone",
      }),
    });
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({
      where: { id: res.data?.eventSuggestion.id },
    });
    expect(row?.directions).toBe(
      "<p>Take the &lt;script&gt;alert(1)&lt;/script&gt; U2 &amp; &quot;walk&quot; &#39;left&#39;<br>then the stairs</p><p>Ring &gt;2 times</p><p>Done</p>"
    );
  });

  it("eventSuggestion stores directions of blanks only as no directions", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData({ directions: " \n\n  \t " }),
    });
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({
      where: { id: res.data?.eventSuggestion.id },
    });
    expect(row?.directions).toBeNull();
  });

  it("eventSuggestion counts the submitted plain text against the limit, not the escaped HTML", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData({ directions: "<".repeat(2000) }),
    });
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({
      where: { id: res.data?.eventSuggestion.id },
    });
    expect(row?.directions).toBe(`<p>${"&lt;".repeat(2000)}</p>`);
  });

  it("eventSuggestion takes a full address without c/o and second line, and no directions", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const { co: _co, street2: _street2, ...required } = FULL;

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData({ fullAddress: required, directions: undefined }),
    });
    expect(res.errors).toBeUndefined();
  });

  it.each(["street1", "houseNumber", "postCode", "city"])(
    "eventSuggestion refuses a full address without %s, and one where it is empty",
    async (key) => {
      const api = await startTestApi();
      await getFactories().user({
        role: "editor",
        ownsSubmittedSuggestions: true,
      });
      const { [key]: _left, ...missing } = FULL as Record<string, string>;

      for (const fullAddress of [missing, { ...FULL, [key]: "" }]) {
        const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
          data: suggestionData({ fullAddress }),
        });
        expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      }
      expect(
        await testDb().event.count({ where: { slug_de: "hofkonzert" } })
      ).toBe(0);
    }
  );

  it.each([
    ["an unknown key", { fullAddress: { ...FULL, country: "DE" } }],
    ["a number as postcode", { fullAddress: { ...FULL, postCode: 10115 } }],
    ["directions over 2000 characters", { directions: "x".repeat(2001) }],
  ])("eventSuggestion refuses %s", async (_name, over) => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData(over),
    });
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(
      await testDb().event.count({ where: { slug_de: "hofkonzert" } })
    ).toBe(0);
  });

  it("a public read of a published event shows the full address and the directions", async () => {
    const api = await startTestApi();
    const event = await getFactories().event({
      status: PublishStatus.PUBLISHED,
      slug: { de: "oeffentlich", en: "public" },
    });
    await testDb().event.update({
      where: { id: event.id },
      data: { fullAddress: FULL, directions: DIRECTIONS },
    });

    const res = await api.gql<EventsData>(READ_QUERY, { slug: "oeffentlich" });
    expect(res.errors).toBeUndefined();
    expect(res.data?.event.fullAddress).toEqual(FULL);
    expect(res.data?.event.directions).toBe(DIRECTIONS);
  });
});
