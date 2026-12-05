/**
 * WP1 – `eventCreate` (test plan Appendix A, E16–E19; 02 §3.3 "`eventCreate`").
 * Payloads in the Create.tsx shape (documents.ts#createPayload).
 * Permission cases of Q18/Q21 (E20, E41, E45, E47) are in event-permissions.test.ts.
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { berlin } from "../../support/time";
import { createPayload, dateRow, eventCreateMutationGQL } from "./documents";

describe("eventCreate", () => {
  it("E16 contributor creates with the Create.tsx payload: DRAFT, owner, dates, terms, location; first/last event date = min/max date", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const [konzert, theater] = base.eventType.terms;
    const loc = (await f.location()).id;
    const contributor = await api.loginAs("contributor");

    const data = createPayload({
      ownerId: base.users.contributor.id,
      title: { de: "Sommerkonzert", en: "Summer concert" },
      slugDe: "sommerkonzert",
      description: { de: "<p>Draußen</p>", en: "<p>Outside</p>" },
      // not in date order
      dates: [
        dateRow(berlin, "2030-06-10", "19:00", "21:00"),
        dateRow(berlin, "2030-06-01", "18:00", "20:00"),
        dateRow(berlin, "2030-06-05"),
      ],
      termIds: [konzert.id, theater.id],
      locationId: loc,
      socialMedia: { website: "https://example.org" },
    });
    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const created = res.data?.eventCreate;
    expect(created).toMatchObject({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: { de: "Sommerkonzert", en: "Summer concert" },
      slug: { de: "sommerkonzert", en: "sommerkonzert-en" },
      description: { de: "<p>Draußen</p>", en: "<p>Outside</p>" },
      socialMedia: { website: "https://example.org" },
    });

    const row = await testDb().event.findUnique({
      where: { id: created?.id ?? -1 },
      include: { dates: true, terms: true, locations: true },
    });
    expect(row).not.toBeNull();
    expect(row?.status).toBe(PublishStatus.DRAFT);
    expect(row?.ownerId).toBe(base.users.contributor.id);
    expect(row?.isImported).toBe(false);
    expect(row?.dates).toHaveLength(3);
    expect(row?.terms.map((t) => t.id).sort()).toEqual(
      [konzert.id, theater.id].sort()
    );
    expect(row?.locations.map((l) => l.id)).toEqual([loc]);
    expect(row?.firstEventDate?.toISOString()).toBe(
      berlin("2030-06-01 00:00").toISOString()
    );
    expect(row?.lastEventDate?.toISOString()).toBe(
      berlin("2030-06-10 00:00").toISOString()
    );
    // fullText is built like the DAO does (admin keyword search depends on it)
    expect(row?.fullText).toContain("Sommerkonzert");
    expect(row?.fullText).toContain("sommerkonzert-en");
  });

  it("eventCreate with isImported: null creates the event with isImported false", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");

    const data = {
      ...createPayload({
        ownerId: base.users.editor.id,
        slugDe: "ohne-import-flag",
      }),
      isImported: null,
    };
    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const id = res.data?.eventCreate?.id;
    expect(id).toBeTypeOf("number");

    const row = await testDb().event.findUnique({ where: { id: id ?? -1 } });
    expect(row).not.toBeNull();
    expect(row?.isImported).toBe(false);
  });

  it("E17 a slug colliding with another event's slugs is rejected with `Slug is not unique in [de,en]`", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    // existing event: slug_de "jazz", slug_en "jazz-en"
    await getFactories().event({ slug: { de: "jazz", en: "jazz-en" } });
    const contributor = await api.loginAs("contributor");

    // Create.tsx derives slug.en = slug.de + "-en", so typing "jazz" collides in both languages
    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      {
        data: createPayload({
          ownerId: base.users.contributor.id,
          slugDe: "jazz",
        }),
      },
      { as: contributor }
    );
    expect(res.data ?? null).toBeNull();
    const msg = res.errors?.[0]?.message ?? "";
    expect(msg).toContain("Slug is not unique");
    expect(msg).toContain("[de,en]");
    expect(await testDb().event.count()).toBe(1);

    // only the EN slug collides -> the SPA marks only slug_en
    const enOnly = await api.gql<EventsData>(
      eventCreateMutationGQL,
      {
        data: {
          ...createPayload({
            ownerId: base.users.contributor.id,
            slugDe: "anderes",
          }),
          slug: { de: "anderes", en: "jazz-en" },
        },
      },
      { as: contributor }
    );
    expect(enOnly.errors?.[0]?.message).toContain("Slug is not unique");
    expect(enOnly.errors?.[0]?.message).toContain("[en]");
    expect(await testDb().event.count()).toBe(1);
  });

  it("E18 slug.de === slug.en is rejected and nothing is written", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const data = {
      ...createPayload({ ownerId: base.users.contributor.id }),
      slug: { de: "gleich", en: "gleich" },
    };

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(res.errors?.[0]?.message).toContain("Slug is not unique");
    expect(res.data ?? null).toBeNull();
    expect(await testDb().event.count()).toBe(0);
  });

  it.each(["user", "anonymous"] as const)(
    "E19 eventCreate as %s is rejected and nothing is written",
    async (who) => {
      const api = await startTestApi();
      const base = getBaseline();
      const session = who === "user" ? await api.loginAs("user") : undefined;
      const data = createPayload({
        ownerId: base.users.user.id,
        slugDe: "verboten",
      });

      const res = await api.gql<EventsData>(
        eventCreateMutationGQL,
        { data },
        { as: session }
      );
      expect(res.errors?.length ?? 0).toBeGreaterThan(0);
      expect(res.data ?? null).toBeNull();
      expect(await testDb().event.count()).toBe(0);
    }
  );
});
