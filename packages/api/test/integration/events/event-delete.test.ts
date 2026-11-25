/**
 * WP1 – `eventDelete` and hero-image cascade protection (test plan Appendix A, E32–E34; 02 §3.3, §5.8).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import {
  EVENT_HERO_QUERY,
  IMAGE_DELETE_MUTATION,
  eventDeleteMutationGQL,
} from "./documents";

describe("eventDelete", () => {
  it("E32 editor deletes with `{ id, scope }` as the SPA sends: result true; event, dates and join rows gone; hero image kept", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const [konzert] = base.eventType.terms;
    const loc = (await f.location()).id;
    const ev = await f.event({
      ownerId: base.users.contributor.id,
      dates: 3,
      termIds: [konzert.id],
      primaryTermIds: [konzert.id],
      locationIds: [loc],
      heroImage: true,
    });
    const heroImageId = (
      await testDb().event.findUnique({ where: { id: ev.id } })
    )?.heroImageId;
    expect(heroImageId).toBeTruthy();
    const editor = await api.loginAs("editor");

    // useDeleteByIdButton.tsx sends { id, scope: config.scope }; scope is not declared by the core document
    const res = await api.gql(
      eventDeleteMutationGQL,
      { id: ev.id, scope: "backend" },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.eventDelete).toEqual({ result: true });

    expect(
      await testDb().event.findUnique({ where: { id: ev.id } })
    ).toBeNull();
    expect(await testDb().eventDate.count()).toBe(0);
    const term = await testDb().term.findUnique({
      where: { id: konzert.id },
      include: { events: true, primaryTermsEvents: true },
    });
    expect(term?.events).toEqual([]);
    expect(term?.primaryTermsEvents).toEqual([]);
    const location = await testDb().location.findUnique({
      where: { id: loc },
      include: { events: true },
    });
    expect(location).not.toBeNull();
    expect(location?.events).toEqual([]);
    expect(
      await testDb().image.findUnique({ where: { id: heroImageId! } })
    ).not.toBeNull();
  });

  it("[BUG] KB-818 after eventDelete the event's hero image is marked DELETED or removed", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ heroImage: true });
    const heroImageId = (
      await testDb().event.findUniqueOrThrow({ where: { id: ev.id } })
    ).heroImageId!;
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      eventDeleteMutationGQL,
      { id: ev.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const images = await testDb().image.findMany({
      where: { id: heroImageId },
      select: { id: true, status: true },
    });
    expect(images.filter((i) => i.status !== ImageStatus.DELETED)).toEqual([]);
  });

  it("E33 a contributor cannot delete a foreign event; it is still present", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.editor.id,
      dates: 2,
    });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql(
      eventDeleteMutationGQL,
      { id: ev.id, scope: "backend" },
      { as: contributor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data ?? null).toBeNull();
    expect(
      await testDb().event.findUnique({ where: { id: ev.id } })
    ).not.toBeNull();
    expect(await testDb().eventDate.count({ where: { eventId: ev.id } })).toBe(
      2
    );
  });
});

describe("hero image cascade protection", () => {
  it("E34 imageDelete of an event's hero image keeps the event; heroImage becomes null", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      heroImage: true,
      status: PublishStatus.PUBLISHED,
    });
    const heroImageId = (
      await testDb().event.findUnique({ where: { id: ev.id } })
    )?.heroImageId;
    expect(heroImageId).toBeTruthy();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      IMAGE_DELETE_MUTATION,
      { id: heroImageId },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.imageDelete).toEqual({ result: true });

    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row).not.toBeNull();
    expect(row?.heroImageId).toBeNull();
    const q = await api.gql(EVENT_HERO_QUERY, { id: ev.id }, { as: editor });
    expect(q.errors).toBeUndefined();
    expect(q.data?.event).toEqual({ id: ev.id, heroImage: null });
  });
});
