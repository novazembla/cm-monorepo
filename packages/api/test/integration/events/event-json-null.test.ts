/**
 * A `null` for a nullable Json column of an event (`meta`, `socialMedia`) is stored as SQL NULL, like
 * the other Json columns (the shared Json null step of the data layer). The payloads are built first,
 * then the column is set to `null` (the payload helpers turn `socialMedia: null` into `{}`).
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { berlin } from "../../support/time";
import {
  createPayload,
  dateRow,
  eventCreateMutationGQL,
  eventUpdateMutationGQL,
  EVENT_SUGGESTION_MUTATION,
  updatePayload,
} from "./documents";
import { formStateOf } from "./helpers";

const isSqlNull = async (id: number, column: "meta" | "socialMedia") => {
  const rows = (await testDb().$queryRawUnsafe(
    `SELECT ("${column}" IS NULL) AS is_sql_null FROM "Event" WHERE id = ${id}`
  )) as { is_sql_null: boolean }[];
  return rows[0]?.is_sql_null;
};

describe("events: null for a Json column", () => {
  it("eventUpdate with socialMedia: null saves and stores SQL NULL", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.editor.id,
      status: PublishStatus.DRAFT,
      title: "Vorher",
    });
    const editor = await api.loginAs("editor");

    const data = {
      ...updatePayload({
        ...(await formStateOf(ev.id)),
        title: { de: "Nachher", en: "After" },
      }),
      socialMedia: null,
    };
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.title_de
    ).toBe("Nachher");
    expect(await isSqlNull(ev.id, "socialMedia")).toBe(true);
  });

  it("eventCreate with socialMedia: null saves and stores SQL NULL", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");

    const data = {
      ...createPayload({
        ownerId: base.users.editor.id,
        slugDe: "ohne-social-media",
        dates: [dateRow(berlin, "2030-06-01")],
      }),
      socialMedia: null,
    };
    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const id = res.data?.eventCreate?.id as number;
    expect(id).toBeGreaterThan(0);
    expect(await isSqlNull(id, "socialMedia")).toBe(true);
  });

  it("eventSuggestion with meta: null saves and stores SQL NULL", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const [konzert] = getBaseline().eventType.terms;

    const data = {
      title: { de: "Hofkonzert", en: "Courtyard concert" },
      slug: { de: "hofkonzert-null", en: "courtyard-concert-null" },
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
      meta: null,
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
    };
    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, { data });

    expect(res.errors).toBeUndefined();
    const id = res.data?.eventSuggestion?.id as number;
    expect(id).toBeGreaterThan(0);
    expect(await isSqlNull(id, "meta")).toBe(true);
  });
});
