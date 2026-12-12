/**
 * WP1 – public event suggestions, expired access token, Events screen side queries
 * (test plan Appendix A, E35–E39; 02 §2.2, §3.3 "`eventSuggestion`", §5.2, §5.5).
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { berlin } from "../../support/time";
import {
  ADMIN_USERS_QUERY,
  EVENT_SUGGESTION_MUTATION,
  MODULE_TAXONOMIES_QUERY,
  dateRow,
} from "./documents";

const suggestionData = (termId: number) => ({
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
  meta: { website: "https://example.org" },
  terms: { connect: [{ id: termId }] },
  dates: { create: [dateRow(berlin, "2030-07-01", "17:00", "19:00")] },
});

describe("eventSuggestion (public)", () => {
  it("E35 creates an event with status SUGGESTION owned by the ownsSubmittedSuggestions user (response typed Location)", async () => {
    const api = await startTestApi();
    const owner = await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const [konzert] = getBaseline().eventType.terms;

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData(konzert.id),
    });
    expect(res.errors).toBeUndefined();

    const rows = await testDb().event.findMany({
      include: { dates: true, terms: true },
    });
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row).toMatchObject({
      status: PublishStatus.SUGGESTION,
      ownerId: owner.id,
      isImported: false,
      title_de: "Hofkonzert",
      slug_en: "courtyard-concert",
      socialMedia: { website: "https://example.org" },
    });
    expect(row.dates).toHaveLength(1);
    expect(row.terms.map((t) => t.id)).toEqual([konzert.id]);
    // characterisation: the Event row is serialised through the `Location` type
    expect(res.data?.eventSuggestion).toMatchObject({
      id: row.id,
      status: PublishStatus.SUGGESTION,
      ownerId: owner.id,
      title: { de: "Hofkonzert", en: "Courtyard concert" },
    });
  });

  it("E36 without a suggestion owner it returns an error and writes nothing", async () => {
    const api = await startTestApi();
    const [konzert] = getBaseline().eventType.terms;

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: suggestionData(konzert.id),
    });
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data ?? null).toBeNull();
    expect(await testDb().event.count()).toBe(0);
    expect(await testDb().eventDate.count()).toBe(0);
  });
});

describe("eventSuggestion (public): no gallery", () => {
  it("a suggestion that carries images is refused and stores nothing; the image stays unlinked", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.user({ role: "editor", ownsSubmittedSuggestions: true });
    const [konzert] = getBaseline().eventType.terms;
    const image = await f.image();

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: {
        ...suggestionData(konzert.id),
        images: { connect: [{ id: image.id }] },
      },
    });

    // the suggestion input type has no `images`
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(res.data ?? null).toBeNull();
    expect(await testDb().event.count()).toBe(0);
    expect(
      await testDb().image.count({ where: { events: { some: {} } } })
    ).toBe(0);
  });
});

describe("eventSuggestion (public) submitter contact data in meta", () => {
  const EVENT_META_QUERY = /* GraphQL */ `
    query ($id: Int) { event(id: $id) { id meta } }
  `;
  // The meta of the public form: the keys come from `pick` over the form values.
  const formMeta = (extra: Record<string, unknown>) => ({
    website: "https://example.org",
    suggestionSubmittersName: "Erika Muster",
    suggestionSubmittersEmail: "erika@example.org",
    suggestionComments: "",
    isSuggestion: true,
    suggestionTandC: true,
    ...extra,
  });

  it("E49 an anonymous event suggestion stores the submitter's phone number in meta, and an editor reads it", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const [konzert] = getBaseline().eventType.terms;
    const meta = formMeta({ suggestionSubmittersPhone: "030 7654321" });

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: { ...suggestionData(konzert.id), meta },
    });
    expect(res.errors).toBeUndefined();
    const id = res.data?.eventSuggestion?.id;

    const row = await testDb().event.findUnique({ where: { id } });
    expect(row?.meta).toMatchObject({
      suggestionSubmittersPhone: "030 7654321",
      suggestionSubmittersName: "Erika Muster",
      suggestionSubmittersEmail: "erika@example.org",
    });

    const editor = await api.loginAs("editor");
    const read = await api.gql<EventsData>(
      EVENT_META_QUERY,
      { id },
      { as: editor }
    );
    expect(read.errors).toBeUndefined();
    expect(read.data?.event?.meta?.suggestionSubmittersPhone).toBe(
      "030 7654321"
    );
    expect(read.data?.event?.meta).toEqual(meta);
  });

  it("E50 a suggestion with an empty phone field stores the empty string as the website sends it", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const [konzert] = getBaseline().eventType.terms;
    const meta = formMeta({ suggestionSubmittersPhone: "" });

    const res = await api.gql<EventsData>(EVENT_SUGGESTION_MUTATION, {
      data: { ...suggestionData(konzert.id), meta },
    });
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({
      where: { id: res.data?.eventSuggestion?.id },
    });
    expect(row?.meta).toEqual(meta);
  });
});

describe("expired access token", () => {
  it("E37 an expired access token with a valid refresh cookie on `events` gives UNAUTHENTICATED `Authentication failed (maybe refresh)`", async () => {
    const api = await startTestApi();
    await getFactories().event({ status: PublishStatus.PUBLISHED });
    const editor = await api.loginAs("editor");
    // 02 §1.3: an access token is a JWT signed with the API secret; generateToken writes nothing to the DB
    const { generateToken } = await import(
      "../../../src/services/serviceToken"
    );
    const expired = generateToken(
      "backend",
      { id: editor.user.id },
      "editor",
      new Date(Date.now() - 60_000),
      "access"
    );

    const res = await api.gql<EventsData>(
      "query { events { totalCount events { id } } }",
      {},
      { token: expired, cookie: editor.refreshCookie }
    );
    expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
    expect(res.errors?.[0]?.message).toBe(
      "Authentication failed (maybe refresh)"
    );
    expect(res.data?.events ?? null).toBeNull();
  });
});

describe("Events screen side queries", () => {
  it('E38 moduleTaxonomies(key: "event") returns the baseline taxonomy with its terms', async () => {
    const api = await startTestApi();
    const base = getBaseline();

    const res = await api.gql<EventsData>(MODULE_TAXONOMIES_QUERY);
    expect(res.errors).toBeUndefined();
    expect(res.data?.moduleTaxonomies).toHaveLength(1);
    const tax = res.data?.moduleTaxonomies?.[0];
    expect(tax).toMatchObject({
      id: base.eventType.taxonomyId,
      name: { de: "Veranstaltungsart", en: "Event type" },
      slug: { de: "veranstaltungsart", en: "event-type" },
      isRequired: false,
    });
    expect(
      [...(tax?.terms ?? [])].sort(
        (a: { id: number }, b: { id: number }) => a.id - b.id
      )
    ).toEqual(
      base.eventType.terms.map((t) => ({
        id: t.id,
        name: { de: t.name_de, en: t.name_en },
        slug: { de: t.name_de.toLowerCase(), en: t.name_en.toLowerCase() },
      }))
    );
  });

  it("E39 adminUsers(roles: [administrator, editor, contributor]) lists the three baseline users with id/firstName/lastName only", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      ADMIN_USERS_QUERY,
      {},
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const users = res.data?.adminUsers ?? [];
    expect(users.map((u: { id: number }) => u.id).sort()).toEqual(
      [
        base.users.administrator.id,
        base.users.editor.id,
        base.users.contributor.id,
      ].sort()
    );
    for (const u of users)
      expect(Object.keys(u).sort()).toEqual(["firstName", "id", "lastName"]);
    expect(
      users.find((u: { id: number }) => u.id === base.users.editor.id)
    ).toEqual({
      id: base.users.editor.id,
      firstName: "Editor",
      lastName: "Test",
    });

    // no other user data is reachable through this public-ish list (AdminUser exposes only these fields)
    const email = await api.gql<EventsData>(
      'query { adminUsers(roles: ["editor"]) { id email } }',
      {},
      { as: editor }
    );
    expect(email.errors?.length ?? 0).toBeGreaterThan(0);
    expect(email.data?.adminUsers ?? null).toBeNull();
  });
});
