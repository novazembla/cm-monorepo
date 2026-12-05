/**
 * A public `eventSuggestion` is stored and returned even when the notification mail to the
 * contact address cannot be sent.
 *
 * Own file: the mail transport is built when the API is imported, so the first startTestApi of
 * the file points SMTP at a closed loopback port. A pass-through spy on the transport shows that
 * the send was attempted and failed.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { expectData } from "../../../support/graphql-result";
import { PublishStatus } from "../../../support/factories";
import { refusedUrl } from "../../../support/fixture-server";
import { apiModule } from "../../../support/interleave";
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
  const port = Number(new URL(await refusedUrl()).port);
  await startTestApi({
    config: { smtp: { host: "127.0.0.1", port, secure: false } },
  }); // first startTestApi of the file
}, 120_000);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("eventSuggestion with a failing mail transport", () => {
  it("an eventSuggestion with a failing mail transport still returns the created suggestion", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    await testDb().setting.create({
      data: {
        scope: "settings",
        key: "contactEmail",
        value: { json: CONTACT },
      },
    });
    const email = await apiModule<
      typeof import("../../../../src/services/serviceEmail")
    >("services/serviceEmail");
    const sendMail = vi.spyOn(email.default.transport, "sendMail");

    const res = await api.gql<SuggestionData>(EVENT_SUGGESTION, {
      data: suggestion(),
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect((sendMail.mock.calls[0][0] as { to?: unknown }).to).toBe(CONTACT);
    await expect(sendMail.mock.results[0].value).rejects.toThrow();

    expect(res.errors).toBeUndefined();
    expect(res.data?.eventSuggestion).toMatchObject({
      status: PublishStatus.SUGGESTION,
    });
    const id = expectData<SuggestionData>(res).eventSuggestion.id;
    expect(await testDb().event.findUnique({ where: { id } })).toMatchObject({
      id,
      status: PublishStatus.SUGGESTION,
    });
  });
});
