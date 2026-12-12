/**
 * WP1 – `eventUpdate` (test plan Appendix A, E21–E30, E40; 02 §3.3 "`eventUpdate`").
 * Payloads in the Update.tsx shape (documents.ts#updatePayload), starting from the
 * form state the SPA would load (helpers.ts#formStateOf).
 * Permission cases of Q18/Q21/Q22 are in event-permissions.test.ts (an owner's save of a PUBLISHED event
 * sends it back to review: E48; an editor keeps it PUBLISHED).
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { berlin } from "../../support/time";
import { dateRow, eventUpdateMutationGQL, updatePayload } from "./documents";
import { formStateOf, idsOf } from "./helpers";
import { expectFound } from "../../support/graphql-result";

const SEARCH = /* GraphQL */ `
  query events($where: JSON) {
    events(where: $where) { totalCount events { id } }
  }
`;

describe("eventUpdate: fields and relations", () => {
  it("E21 editor saves another owner's event with the Update.tsx payload", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const [konzert] = base.eventType.terms;
    const ev = await f.event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.FORREVIEW,
    });
    const editor = await api.loginAs("editor");

    const form = await formStateOf(ev.id);
    const data = updatePayload({
      ...form,
      title: { de: "Neuer Titel", en: "New title" },
      description: { de: "<p>Neu</p>", en: "<p>New</p>" },
      address: "Hauptstraße 5",
      organiser: "Verein",
      isFree: true,
      ticketFee: "",
      termIds: [konzert.id],
      socialMedia: { instagram: "@x" },
      status: PublishStatus.PUBLISHED,
    });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.eventUpdate).toMatchObject({
      id: ev.id,
      ownerId: base.users.contributor.id,
      status: PublishStatus.PUBLISHED,
      title: { de: "Neuer Titel", en: "New title" },
    });

    const row = await testDb().event.findUnique({
      where: { id: ev.id },
      include: { terms: true, dates: true },
    });
    expect(row).toMatchObject({
      title_de: "Neuer Titel",
      title_en: "New title",
      description_de: "<p>Neu</p>",
      address: "Hauptstraße 5",
      organiser: "Verein",
      isFree: true,
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.contributor.id,
      socialMedia: { instagram: "@x" },
    });
    expect(row?.terms.map((t) => t.id)).toEqual([konzert.id]);
    expect(row?.dates).toHaveLength(1);
  });

  it("E22 date diff: kept rows keep their id, a changed row is updated, a new row is added, a dropped row is deleted", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ev = await f.event({
      dates: [
        { day: "2030-05-01" },
        { day: "2030-05-02" },
        { day: "2030-05-03" },
      ],
    });
    const editor = await api.loginAs("editor");
    const form = await formStateOf(ev.id);
    const [keep, change, drop] = expectFound(form.dates, "form.dates");

    const changed = dateRow(berlin, "2030-05-12", "20:00", "23:00", change.id);
    const added = dateRow(berlin, "2030-05-20", "11:00", "13:00");
    const data = updatePayload({ ...form, dates: [keep, changed, added] });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const rows = await testDb().eventDate.findMany({
      where: { eventId: ev.id },
      orderBy: { date: "asc" },
    });
    expect(rows).toHaveLength(3);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(expectFound(keep.id, "keep.id"))?.begin.toISOString()).toBe(
      keep.begin
    );
    expect(byId.get(expectFound(keep.id, "keep.id"))?.end.toISOString()).toBe(
      keep.end
    );
    expect(
      byId.get(expectFound(change.id, "change.id"))?.date.toISOString()
    ).toBe(changed.date);
    expect(
      byId.get(expectFound(change.id, "change.id"))?.begin.toISOString()
    ).toBe(changed.begin);
    expect(
      byId.get(expectFound(change.id, "change.id"))?.end.toISOString()
    ).toBe(changed.end);
    expect(byId.has(expectFound(drop.id, "drop.id"))).toBe(false);
    const fresh = rows.filter((r) => r.id !== keep.id && r.id !== change.id);
    expect(fresh).toHaveLength(1);
    expect(fresh[0].begin.toISOString()).toBe(added.begin);
    expect(fresh[0].id).toBeGreaterThan(expectFound(drop.id, "drop.id"));
  });

  it("eventUpdate answers the saved dates with their ids, a new row included", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ dates: [{ day: "2030-05-01" }] });
    const editor = await api.loginAs("editor");
    const form = await formStateOf(ev.id);
    const [kept] = expectFound(form.dates, "form.dates");
    const added = dateRow(berlin, "2030-05-20", "11:00", "13:00");

    const res = await api.gql<{
      eventUpdate: { dates: { id: number; begin: string; end: string }[] };
    }>(
      eventUpdateMutationGQL,
      { id: ev.id, data: updatePayload({ ...form, dates: [kept, added] }) },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const stored = await testDb().eventDate.findMany({
      where: { eventId: ev.id },
      orderBy: { begin: "asc" },
    });
    expect(stored).toHaveLength(2);
    const answered = [...(res.data?.eventUpdate.dates ?? [])].sort((a, b) =>
      a.begin.localeCompare(b.begin)
    );
    expect(answered.map((d) => d.id)).toEqual(stored.map((d) => d.id));
    expect(answered[1]).toMatchObject({
      begin: added.begin,
      end: added.end,
    });
  });

  it("E23 eventUpdate without `dates` deletes all dates (intended for now, Q17)", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ dates: 3 });
    const editor = await api.loginAs("editor");
    const { dates: _omit, ...data } = updatePayload(await formStateOf(ev.id));

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(await testDb().eventDate.count({ where: { eventId: ev.id } })).toBe(
      0
    );
  });

  it("E24 locations `{ set: { id } }` replaces, `{ set: [] }` clears", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const l1 = (await f.location()).id;
    const l2 = (await f.location()).id;
    const ev = await f.event({ locationIds: [l1] });
    const editor = await api.loginAs("editor");
    const locs = async () =>
      idsOf(
        (
          await testDb().event.findUnique({
            where: { id: ev.id },
            include: { locations: true },
          })
        )?.locations
      );

    const replaced = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({ ...(await formStateOf(ev.id)), locationId: l2 }),
      },
      { as: editor }
    );
    expect(replaced.errors).toBeUndefined();
    expect(await locs()).toEqual([l2]);

    const cleared = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          locationId: undefined,
        }),
      },
      { as: editor }
    );
    expect(cleared.errors).toBeUndefined();
    expect(await locs()).toEqual([]);
  });

  it("E25 terms `{ set: [...] }` replaces the terms", async () => {
    const api = await startTestApi();
    const [konzert, theater, ausstellung] = getBaseline().eventType.terms.map(
      (t) => t.id
    );
    const ev = await getFactories().event({ termIds: [konzert, theater] });
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          termIds: [theater, ausstellung],
        }),
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({
      where: { id: ev.id },
      include: { terms: true },
    });
    expect(idsOf(row?.terms)).toEqual([theater, ausstellung]);
  });

  it("E26 heroImage `{ connect, update: { cropPosition, alt_de, credits_de } }` links and updates the image", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ev = await f.event();
    const img = await f.image();
    const editor = await api.loginAs("editor");

    const data = updatePayload({
      ...(await formStateOf(ev.id)),
      heroImage: {
        id: img.id,
        cropPosition: 2,
        alt: { de: "Bühne", en: "Stage" },
        credits: { de: "A", en: "A" },
      },
    });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.heroImageId).toBe(img.id);
    const image = await testDb().image.findUnique({ where: { id: img.id } });
    expect(image).toMatchObject({
      cropPosition: 2,
      alt_de: "Bühne",
      alt_en: "Stage",
      credits_de: "A",
      credits_en: "A",
    });
  });

  it("E26 heroImage update on an event that already shows that image updates crop position and texts", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ heroImage: true });
    const editor = await api.loginAs("editor");
    const form = await formStateOf(ev.id);

    const data = updatePayload({
      ...form,
      heroImage: {
        id: expectFound(form.heroImage, "form.heroImage").id,
        cropPosition: 3,
        alt: { de: "Neu", en: "New" },
        credits: { de: "C", en: "C" },
      },
    });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const image = await testDb().image.findUnique({
      where: { id: expectFound(form.heroImage, "form.heroImage").id },
    });
    expect(image).toMatchObject({
      cropPosition: 3,
      alt_de: "Neu",
      alt_en: "New",
    });
  });
});

describe("eventUpdate: known defects", () => {
  it("removing all dates clears firstEventDate and lastEventDate", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ dates: 2 });
    const before = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(before?.firstEventDate).not.toBeNull();
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({ ...(await formStateOf(ev.id)), dates: [] }),
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(await testDb().eventDate.count({ where: { eventId: ev.id } })).toBe(
      0
    );
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect({
      firstEventDate: row?.firstEventDate ?? null,
      lastEventDate: row?.lastEventDate ?? null,
    }).toEqual({
      firstEventDate: null,
      lastEventDate: null,
    });
  });

  it("updating title.en to an empty string stores an empty title_en", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      title: { de: "Titel", en: "Title" },
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          title: { de: "Titel", en: "" },
        }),
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.title_de).toBe("Titel");
    expect(row?.title_en).toBe("");
  });

  it("an update that omits metaDesc keeps the event findable by a word from metaDesc", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      title: "Oper",
      metaDesc: { de: "Zauberflötenabend im Hof", en: "Magic flute night" },
    });
    const editor = await api.loginAs("editor");
    const where = {
      fullText: { contains: "zauberflötenabend", mode: "insensitive" },
    };

    const before = await api.gql<EventsData>(SEARCH, { where }, { as: editor });
    expect(idsOf(before.data?.events?.events)).toEqual([ev.id]);

    const { metaDesc: _omit, ...data } = updatePayload({
      ...(await formStateOf(ev.id)),
      title: { de: "Oper im Hof", en: "Opera" },
    });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    // metaDesc itself is unchanged …
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.metaDesc_de
    ).toBe("Zauberflötenabend im Hof");
    // … so the keyword search must still find the event
    const after = await api.gql<EventsData>(SEARCH, { where }, { as: editor });
    expect(idsOf(after.data?.events?.events)).toEqual([ev.id]);
  });

  it("eventUpdate with isImported: null leaves isImported unchanged", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ isImported: true });
    const editor = await api.loginAs("editor");

    const data = {
      ...updatePayload({
        ...(await formStateOf(ev.id)),
        title: { de: "Titel neu", en: "Title new" },
      }),
      isImported: null,
    };
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.isImported).toBe(true);
    expect(row?.title_de).toBe("Titel neu");
  });
});

describe("eventUpdate: access and errors", () => {
  it("E29 contributor updates an own event (saved) but not a foreign one (rejected, unchanged)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const own = await f.event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: "Eigen",
    });
    const foreign = await f.event({
      ownerId: base.users.editor.id,
      status: PublishStatus.DRAFT,
      title: "Fremd",
    });
    const contributor = await api.loginAs("contributor");

    const ok = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: own.id,
        data: updatePayload({
          ...(await formStateOf(own.id)),
          title: { de: "Eigen neu", en: "Own new" },
        }),
      },
      { as: contributor }
    );
    expect(ok.errors).toBeUndefined();
    expect(
      (await testDb().event.findUnique({ where: { id: own.id } }))?.title_de
    ).toBe("Eigen neu");

    const before = await testDb().event.findUnique({
      where: { id: foreign.id },
    });
    const denied = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: foreign.id,
        data: updatePayload({
          ...(await formStateOf(foreign.id)),
          title: { de: "Gekapert", en: "Hijacked" },
        }),
      },
      { as: contributor }
    );
    expect(denied.errors?.length ?? 0).toBeGreaterThan(0);
    expect(denied.data ?? null).toBeNull();
    const after = await testDb().event.findUnique({
      where: { id: foreign.id },
    });
    expect(after?.title_de).toBe("Fremd");
    expect(after?.updatedAt.toISOString()).toBe(
      before?.updatedAt.toISOString()
    );
  });

  it("E30 eventUpdate with an unknown id (editor) returns a GraphQL error and no data", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event();
    const editor = await api.loginAs("editor");
    const data = updatePayload({
      ...(await formStateOf(ev.id)),
      slug: { de: "unbekannt", en: "unknown" },
    });

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: 9999, data },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data ?? null).toBeNull();
    expect(await testDb().event.count()).toBe(1);
  });
});

describe("eventUpdate: the gallery", () => {
  const stored = (id: number) =>
    testDb().event.findUniqueOrThrow({
      where: { id },
      include: {
        images: { orderBy: [{ orderNumber: "asc" }, { id: "asc" }] },
      },
    });

  it("an editor orders the gallery and changes the texts of its images with the Update.tsx shape", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ images: 3 });
    const [a, b, c] = ev.images.map((i) => i.id);
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          images: [
            { id: c, alt: { de: "Drittes", en: "Third" } },
            { id: a, credits: { de: "Foto A", en: "Photo A" } },
            { id: b },
          ],
        }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const row = await stored(ev.id);
    expect(row.images.map((i) => i.id)).toEqual([c, a, b]);
    expect(row.images.map((i) => i.orderNumber)).toEqual([0, 1, 2]);
    expect(row.images[0]).toMatchObject({ alt_de: "Drittes", alt_en: "Third" });
    expect(row.images[1]).toMatchObject({
      credits_de: "Foto A",
      credits_en: "Photo A",
    });
  });

  it("connects a new image and lets go of one with disconnect; the image row stays", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ev = await f.event({ images: 2 });
    const added = await f.image();
    const [first, second] = ev.images.map((i) => i.id);
    const editor = await api.loginAs("editor");
    const base = updatePayload(await formStateOf(ev.id));
    const { images: _images, ...rest } = base;

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: {
          ...rest,
          images: {
            connect: [{ id: added.id }],
            disconnect: [{ id: first }],
          },
        },
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      (await stored(ev.id)).images.map((i) => i.id).sort((x, y) => x - y)
    ).toEqual([second, added.id].sort((x, y) => x - y));
    expect(
      await testDb().image.findUniqueOrThrow({ where: { id: first } })
    ).toMatchObject({ status: 4 });
  });

  it("a save that sends no images leaves the gallery as it is", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ images: 2 });
    const editor = await api.loginAs("editor");
    const { images: _images, ...rest } = updatePayload(
      await formStateOf(ev.id)
    );

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data: rest },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect((await stored(ev.id)).images.map((i) => i.id)).toEqual(
      ev.images.map((i) => i.id)
    );
  });

  it("an empty set empties the gallery without deleting the images", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ images: 2 });
    const editor = await api.loginAs("editor");
    const { images: _images, ...rest } = updatePayload(
      await formStateOf(ev.id)
    );

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data: { ...rest, images: { set: [] } } },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect((await stored(ev.id)).images).toEqual([]);
    expect(await testDb().image.count({ where: { status: 4 } })).toBe(2);
  });
});
