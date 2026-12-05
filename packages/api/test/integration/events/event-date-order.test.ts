/**
 * An event date whose end lies before its begin is refused by every operation that writes event dates
 * (`eventSuggestion`, `eventCreate`, `eventUpdate`), with the code BAD_USER_INPUT and a message that
 * names begin and end. The three operations share the date rule of the data layer; one row each.
 * A date that ends at its begin or later is accepted.
 */
import { describe, expect, it } from "vitest";
import { startTestApi, type GqlResult } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { berlin } from "../../support/time";
import { EVENT_SUGGESTION } from "../images/documents";
import {
  createPayload,
  type DateRow,
  dateRow,
  eventCreateMutationGQL,
} from "./documents";
import { eventUpdateMutationGQL, updatePayload } from "./documents";
import { formStateOf } from "./helpers";
import { expectFound } from "../../support/graphql-result";

type Api = Awaited<ReturnType<typeof startTestApi>>;

/** the answer of an operation, and the stored dates it concerns before and after it ran */
interface Outcome {
  res: GqlResult;
  before: StoredDate[];
  stored: () => Promise<StoredDate[]>;
}
type StoredDate = { date: string; begin: string; end: string };

const storedDates = async (eventId?: number): Promise<StoredDate[]> =>
  (
    await testDb().eventDate.findMany({
      where: eventId === undefined ? {} : { eventId },
      orderBy: { id: "asc" },
    })
  ).map((d) => ({
    date: d.date.toISOString(),
    begin: d.begin.toISOString(),
    end: d.end.toISOString(),
  }));

const reversed = () => dateRow(berlin, "2030-07-01", "19:00", "17:00");
const sameTime = () => dateRow(berlin, "2030-07-01", "19:00", "19:00");

const suggestionData = (dates: unknown[]) => ({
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
  terms: { connect: [{ id: getBaseline().eventType.terms[0].id }] },
  dates: { create: dates },
});

/** each operation sends the given date row and answers the GraphQL result plus the count of dates stored for the event it concerns */
const operations: Array<
  [string, (api: Api, row: ReturnType<typeof dateRow>) => Promise<Outcome>]
> = [
  [
    "eventSuggestion",
    async (api, row) => {
      await getFactories().user({
        role: "editor",
        ownsSubmittedSuggestions: true,
      });
      const before = await storedDates();
      const res = await api.gql(EVENT_SUGGESTION, {
        data: suggestionData([
          { date: row.date, begin: row.begin, end: row.end },
        ]),
      });
      return { res, before, stored: () => storedDates() };
    },
  ],
  [
    "eventCreate",
    async (api, row) => {
      const editor = await api.loginAs("editor");
      const before = await storedDates();
      const res = await api.gql(
        eventCreateMutationGQL,
        {
          data: createPayload({
            ownerId: getBaseline().users.editor.id,
            dates: [row],
          }),
        },
        { as: editor }
      );
      return { res, before, stored: () => storedDates() };
    },
  ],
  [
    "eventUpdate with a new date",
    async (api, row) => {
      const ev = await getFactories().event({ dates: 1 });
      const editor = await api.loginAs("editor");
      const form = await formStateOf(ev.id);
      const before = await storedDates(ev.id);
      const res = await api.gql(
        eventUpdateMutationGQL,
        {
          id: ev.id,
          data: updatePayload({
            ...form,
            dates: [...expectFound(form.dates, "form.dates"), row],
          }),
        },
        { as: editor }
      );
      return { res, before, stored: () => storedDates(ev.id) };
    },
  ],
  [
    "eventUpdate with a changed date",
    async (api, row) => {
      const ev = await getFactories().event({ dates: 1 });
      const editor = await api.loginAs("editor");
      const form = await formStateOf(ev.id);
      const kept = expectFound(form.dates, "form.dates")[0];
      const before = await storedDates(ev.id);
      const res = await api.gql(
        eventUpdateMutationGQL,
        {
          id: ev.id,
          data: updatePayload({
            ...form,
            dates: [{ ...row, id: kept.id }],
          }),
        },
        { as: editor }
      );
      return { res, before, stored: () => storedDates(ev.id) };
    },
  ],
];

describe("event dates: the end lies before the begin", () => {
  it.each(operations)(
    "%s refuses the date as BAD_USER_INPUT and names begin and end",
    async (_name, run) => {
      const api = await startTestApi();
      const { res } = await run(api, reversed());

      expect(res.errors).toHaveLength(1);
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toMatch(/begin/i);
      expect(res.errors?.[0]?.message).toMatch(/end/i);
    }
  );

  it.each(operations)(
    "%s stores nothing of a refused date: the stored dates are as they were",
    async (_name, run) => {
      const api = await startTestApi();
      const { before, stored } = await run(api, reversed());

      expect(await stored()).toEqual(before);
    }
  );

  it.each(operations)(
    "%s accepts a date that ends at its begin",
    async (_name, run) => {
      const api = await startTestApi();
      const { res } = await run(api, sameTime());

      expect(res.errors).toBeUndefined();
    }
  );
});

describe("event dates: a changed date that sends only one of begin and end", () => {
  /** a stored date 10:00-12:00 on 2030-07-01 (Berlin); the sent row names only the changed value */
  const sendOnly = (kind: "end" | "begin") =>
    kind === "end"
      ? { end: berlin("2030-07-01 09:00").toISOString() }
      : { begin: berlin("2030-07-01 13:00").toISOString() };

  it.each([["end"], ["begin"]] as const)(
    "a changed date that sends only the %s is checked against the stored value: refused as BAD_USER_INPUT, the stored date unchanged",
    async (kind) => {
      const api = await startTestApi();
      const ev = await getFactories().event({
        dates: [{ day: "2030-07-01", begin: "10:00", end: "12:00" }],
      });
      const editor = await api.loginAs("editor");
      const form = await formStateOf(ev.id);
      const kept = expectFound(form.dates, "form.dates")[0];
      const before = await storedDates(ev.id);

      const res = await api.gql(
        eventUpdateMutationGQL,
        {
          id: ev.id,
          data: updatePayload({
            ...form,
            dates: [
              {
                id: kept.id,
                date: kept.date,
                ...sendOnly(kind),
              } as unknown as DateRow,
            ],
          }),
        },
        { as: editor }
      );

      expect(res.errors).toHaveLength(1);
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toMatch(/begin/i);
      expect(await storedDates(ev.id)).toEqual(before);
    }
  );
});
