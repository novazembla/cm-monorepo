/**
 * The notification mail of a public location `suggestion` goes to the `contactEmail` setting and
 * links to the admin Update screen of the new location. Without a contact address the suggestion
 * is still stored and no mail is sent (checked in Mailpit; the mutation awaits the send before it
 * answers, so an empty Mailpit means "not sent").
 *
 * Own file: the mail transport is built when the API is imported, so the first startTestApi of
 * the file passes the Mailpit config, together with the HERE geocoder stub the suggestion uses
 * (both `geoCodingProvider` keys point at it).
 */
import type { LocationsData } from "./types";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi, type TestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { geocoderConfig, startGeocoderStub } from "../../support/geocoder";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { LOCATION_SUGGESTION } from "./documents";

const CONTACT = "contact@test.local";

let mail: MailCapture;
let api: TestApi;

const suggestion = () => ({
  title: { de: "Hofgalerie", en: "Courtyard gallery" },
  slug: { de: "hofgalerie", en: "courtyard-gallery" },
  description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
  meta: {},
  address: {
    co: "",
    street1: "Pariser Platz",
    street2: "",
    houseNumber: "1",
    postCode: "10117",
    city: "Berlin",
  },
});

beforeAll(async () => {
  mail = await startMailCapture();
  const here = await startGeocoderStub("here");
  api = await startTestApi({
    config: {
      ...mail.apiConfig,
      ...geocoderConfig(here),
      geoCodingProvider: { autocomplete: "here", import: "here" },
    },
  }); // first startTestApi of the file
}, 120_000);

beforeEach(async () => {
  await mail.clear();
  await getFactories().user({ role: "editor", ownsSubmittedSuggestions: true });
});

describe("location suggestion notification mail", () => {
  it("with contactEmail set, one mail with the link /locations/update/<id> goes to that address; unset, no mail is sent (L-A43)", async () => {
    // unset: stored, no mail
    expect(
      await testDb().setting.findFirst({ where: { key: "contactEmail" } })
    ).toBeNull();
    const silent = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion(),
    });
    expect(silent.errors).toBeUndefined();
    expect(
      await testDb().location.findUnique({
        where: { id: silent.data?.suggestion?.id },
      })
    ).toMatchObject({ status: PublishStatus.SUGGESTION });
    expect(await mail.messages()).toEqual([]);

    // set: exactly one mail to the contact address with the admin link
    await getFactories().setting({ key: "contactEmail", json: CONTACT });
    const res = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: {
        ...suggestion(),
        slug: { de: "hofgalerie-2", en: "courtyard-gallery-2" },
      },
    });
    expect(res.errors).toBeUndefined();
    const [msg] = await mail.waitFor(CONTACT);
    expect(msg.text).toContain(`/locations/update/${res.data?.suggestion?.id}`);
    expect(await mail.messages()).toHaveLength(1);
  });
});
