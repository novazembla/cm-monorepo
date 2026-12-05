/**
 * The notification mail of a public `eventSuggestion` goes to the `contactEmail` setting, read
 * at the time of the suggestion. Without a contact address the suggestion is still stored and no
 * mail is sent (checked in Mailpit). The second test shows that the mail path works when the
 * address is set, so an empty Mailpit in the first test means "not sent".
 *
 * Own file: the mail transport is built when the API is imported, so the first startTestApi of
 * the file passes the Mailpit config. The mutation awaits the send before it answers.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { expectData } from "../../../support/graphql-result";
import { PublishStatus } from "../../../support/factories";
import { startMailCapture, type MailCapture } from "../../../support/mail";
import { berlin } from "../../../support/time";

interface SuggestionData {
  eventSuggestion: { id: number };
}

const EVENT_SUGGESTION = /* GraphQL */ `
  mutation eventSuggestion($data: EventSuggestionInput!) {
    eventSuggestion(data: $data) { id status }
  }
`;

const CONTACT = "contact@test.local";

let mail: MailCapture;

const suggestion = () => ({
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
  dates: {
    create: [
      {
        date: berlin("2030-07-01 00:00").toISOString(),
        begin: berlin("2030-07-01 17:00").toISOString(),
        end: berlin("2030-07-01 19:00").toISOString(),
      },
    ],
  },
});

beforeAll(async () => {
  mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

beforeEach(async () => {
  await mail.clear();
  await getFactories().user({ role: "editor", ownsSubmittedSuggestions: true });
});

describe("eventSuggestion notification mail and the contactEmail setting", () => {
  it("with contactEmail unset, an eventSuggestion is stored and no mail is sent", async () => {
    const api = await startTestApi();
    expect(
      await testDb().setting.findFirst({ where: { key: "contactEmail" } })
    ).toBeNull();

    const res = await api.gql<SuggestionData>(EVENT_SUGGESTION, {
      data: suggestion(),
    });

    expect(res.errors).toBeUndefined();
    const id = res.data?.eventSuggestion?.id;
    expect(await testDb().event.findUnique({ where: { id } })).toMatchObject({
      id,
      status: PublishStatus.SUGGESTION,
    });
    expect(await mail.messages()).toEqual([]);
  });

  it("with contactEmail set, the eventSuggestion notification mail goes to that address", async () => {
    const api = await startTestApi();
    await testDb().setting.create({
      data: {
        scope: "settings",
        key: "contactEmail",
        value: { json: CONTACT },
      },
    });

    const res = await api.gql<SuggestionData>(EVENT_SUGGESTION, {
      data: suggestion(),
    });

    expect(res.errors).toBeUndefined();
    const [msg] = await mail.waitFor(CONTACT);
    expect(msg.text).toContain(
      `/events/update/${expectData<SuggestionData>(res).eventSuggestion.id}`
    );
  });

  it("with several comma-separated addresses in contactEmail, one notification mail goes to all of them", async () => {
    const api = await startTestApi();
    await testDb().setting.create({
      data: {
        scope: "settings",
        key: "contactEmail",
        value: { json: "first@test.local, second@test.local" },
      },
    });

    const res = await api.gql<SuggestionData>(EVENT_SUGGESTION, {
      data: suggestion(),
    });

    expect(res.errors).toBeUndefined();
    const [msg] = await mail.waitFor("second@test.local");
    expect(msg.to.sort()).toEqual(["first@test.local", "second@test.local"]);
    expect(await mail.messages()).toHaveLength(1);
  });
});
