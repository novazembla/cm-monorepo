/**
 * The plain-text `address` of an event as it is today: `eventCreate` and `eventSuggestion`
 * store it and a read answers it back (`eventUpdate` and the editor read are pinned by
 * event-update.test.ts E21 and event-read.test.ts E12). `eventSuggestion` no longer takes it.
 */
import { expectData } from "../../support/graphql-result";
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { berlin } from "../../support/time";
import {
  EVENT_SUGGESTION_MUTATION,
  EVENT_UPDATE_SCREEN_QUERY,
  createPayload,
  dateRow,
  eventCreateMutationGQL,
} from "./documents";

describe("event address", () => {
  it("eventCreate stores the address, also an empty one, and a read answers it (EP-06)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const ids: number[] = [];
    for (const [i, address] of ["Parkweg 7, 10115 Berlin", ""].entries()) {
      const res = await api.gql<EventsData>(
        eventCreateMutationGQL,
        {
          data: createPayload({
            ownerId: editor.user.id,
            slugDe: `adress-anker-${i}`,
            address,
            dates: [dateRow(berlin, "2030-08-01")],
          }),
        },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
      ids.push(expectData<EventsData>(res).eventCreate.id);
    }

    for (const [i, address] of ["Parkweg 7, 10115 Berlin", ""].entries()) {
      const row = await testDb().event.findUnique({ where: { id: ids[i] } });
      expect(row?.address).toBe(address);
      const read = await api.gql<EventsData>(
        EVENT_UPDATE_SCREEN_QUERY,
        { id: ids[i] },
        { as: editor }
      );
      expect(read.errors).toBeUndefined();
      expect(expectData<EventsData>(read).event.address).toBe(address);
    }
  });

  it("eventSuggestion no longer takes the free-text address: it is refused as BAD_USER_INPUT and nothing is stored (EP-06, owner decision D6)", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const [konzert] = getBaseline().eventType.terms;

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: {
        title: { de: "Hofkonzert", en: "Courtyard concert" },
        slug: { de: "hofkonzert", en: "courtyard-concert" },
        description: { de: "<p>V</p>", en: "<p>S</p>" },
        address: "Hinterhof 3, 10999 Berlin",
        fullAddress: {
          street1: "Hinterhof",
          houseNumber: "3",
          postCode: "10999",
          city: "Berlin",
        },
        organiser: "Nachbarschaft",
        isFree: true,
        ticketFee: "",
        terms: { connect: [{ id: konzert.id }] },
        dates: { create: [dateRow(berlin, "2030-07-01", "17:00", "19:00")] },
      },
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(res.data?.eventSuggestion).toBeUndefined();
    expect(
      await testDb().event.count({ where: { slug_de: "hofkonzert" } })
    ).toBe(0);
  });
});
