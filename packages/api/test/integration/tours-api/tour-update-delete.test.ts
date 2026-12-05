/**
 * `tourUpdate` with the Update.tsx payload (documents.ts › updatePayload) and `tourDelete` as the
 * Index list sends it: who may change or remove which tour, the hero image and path an editor
 * saves, the refusal for tours that still have stops, unknown ids, and the translated columns.
 */
import type { ToursData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus, TOUR_PATH } from "../../support/factories";
import {
  TOUR_DELETE,
  TOUR_UPDATE,
  formStateOf,
  updatePayload,
} from "./documents";

const { DRAFT, FORREVIEW, PUBLISHED, TRASHED } = PublishStatus;

/** A tour with two stops at published locations. */
async function tourWithTwoStops() {
  const f = getFactories();
  const tour = await f.tour({ status: DRAFT });
  const loc = await f.location();
  const a = await f.tourStop({
    tourId: tour.id,
    locationId: loc.id,
    ownerFromTour: true,
    number: 1,
  });
  const b = await f.tourStop({
    tourId: tour.id,
    locationId: loc.id,
    ownerFromTour: true,
    number: 2,
  });
  return { tour, stops: [a, b] };
}

describe("tourUpdate", () => {
  it("an editor saves another owner's tour with the Update.tsx payload: path FeatureCollection and hero image connect with cropPosition, alt and credits (T-A18)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const base = getBaseline();
    const tour = await f.tour({
      ownerId: base.users.contributor.id,
      status: DRAFT,
      title: { de: "Alt", en: "Old" },
    });
    const image = await f.image();
    const editor = await api.loginAs("editor");

    const data = updatePayload({
      ...(await formStateOf(tour.id)),
      title: { de: "Neu", en: "New" },
      status: PUBLISHED,
      path: TOUR_PATH,
      heroImage: {
        id: image.id,
        cropPosition: 2,
        alt: { de: "Bild", en: "Picture" },
        credits: { de: "A", en: "A" },
      },
    });
    const res = await api.gql<ToursData>(
      TOUR_UPDATE,
      { id: tour.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.tourUpdate).toMatchObject({
      id: tour.id,
      title: { de: "Neu", en: "New" },
    });

    const row = await testDb().tour.findUnique({
      where: { id: tour.id },
      include: { heroImage: true },
    });
    expect(row).toMatchObject({
      ownerId: base.users.contributor.id,
      status: PUBLISHED,
      title_de: "Neu",
      title_en: "New",
      path: TOUR_PATH,
      heroImageId: image.id,
    });
    expect(row?.heroImage).toMatchObject({
      cropPosition: 2,
      alt_de: "Bild",
      alt_en: "Picture",
      credits_de: "A",
      credits_en: "A",
    });
  });

  it.each([
    ["DRAFT", DRAFT],
    ["FORREVIEW", FORREVIEW],
    ["TRASHED", TRASHED],
  ] as const)(
    "a contributor saves an own tour with status %s (T-A19)",
    async (_name, status) => {
      const api = await startTestApi();
      const own = await getFactories().tour({
        ownerId: getBaseline().users.contributor.id,
        status: DRAFT,
        title: "Eigene",
      });
      const contributor = await api.loginAs("contributor");

      const data = updatePayload({
        ...(await formStateOf(own.id)),
        title: { de: "Eigene neu", en: "Own new" },
        status,
      });
      const res = await api.gql<ToursData>(
        TOUR_UPDATE,
        { id: own.id, data },
        { as: contributor }
      );
      expect(res.errors).toBeUndefined();
      expect(
        await testDb().tour.findUnique({ where: { id: own.id } })
      ).toMatchObject({
        status,
        title_de: "Eigene neu",
        ownerId: getBaseline().users.contributor.id,
      });
    }
  );

  it("a contributor's tourUpdate of another owner's tour is rejected and the tour is unchanged (T-A19)", async () => {
    const api = await startTestApi();
    const foreign = await getFactories().tour({
      ownerId: getBaseline().users.editor.id,
      status: DRAFT,
      title: "Fremd",
    });
    const before = await testDb().tour.findUnique({
      where: { id: foreign.id },
    });
    const contributor = await api.loginAs("contributor");

    const data = updatePayload({
      ...(await formStateOf(foreign.id)),
      title: { de: "Gekapert", en: "Hijacked" },
    });
    const res = await api.gql<ToursData>(
      TOUR_UPDATE,
      { id: foreign.id, data },
      { as: contributor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data ?? null).toBeNull();
    expect(
      await testDb().tour.findUnique({ where: { id: foreign.id } })
    ).toEqual(before);
  });

  it("updating title.en and teaser.en of a tour to empty strings stores empty title_en and teaser_en (T-A24)", async () => {
    const api = await startTestApi();
    const tour = await getFactories().tour({
      title: { de: "Rundgang", en: "Walk" },
      teaser: { de: "Kurz", en: "Short" },
    });
    const editor = await api.loginAs("editor");

    // sent directly (the admin form leaves an empty language out of the payload altogether)
    const data = {
      ...updatePayload(await formStateOf(tour.id)),
      title: { de: "Rundgang", en: "" },
      teaser: { de: "Kurz", en: "" },
    };
    const res = await api.gql<ToursData>(
      TOUR_UPDATE,
      { id: tour.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().tour.findUnique({ where: { id: tour.id } });
    expect({
      title_de: row?.title_de,
      title_en: row?.title_en,
      teaser_en: row?.teaser_en,
    }).toEqual({ title_de: "Rundgang", title_en: "", teaser_en: "" });
  });

  it("a tour title sent as an inline JSON literal is saved like one sent as a variable (T-A24)", async () => {
    const api = await startTestApi();
    const tour = await getFactories().tour({ title: "Alt" });
    const form = await formStateOf(tour.id);
    const editor = await api.loginAs("editor");

    const doc = /* GraphQL */ `
      mutation ($id: Int!, $slug: JSON!, $empty: JSON!, $path: JSON!, $owner: JSON!, $status: Int!, $orderNumber: Int!) {
        tourUpdate(
          id: $id
          data: {
            title: { de: "Inline Titel", en: "Inline title" }
            slug: $slug
            duration: $empty
            distance: $empty
            teaser: $empty
            description: $empty
            path: $path
            owner: $owner
            status: $status
            orderNumber: $orderNumber
          }
        ) {
          id
        }
      }
    `;
    const res = await api.gql<ToursData>(
      doc,
      {
        id: tour.id,
        slug: form.slug,
        empty: {},
        path: {},
        owner: { connect: { id: form.ownerId } },
        status: form.status,
        orderNumber: form.orderNumber,
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const after = await testDb().tour.findUnique({ where: { id: tour.id } });
    expect({ de: after?.title_de, en: after?.title_en }).toEqual({
      de: "Inline Titel",
      en: "Inline title",
    });
  });
});

describe("tourDelete", () => {
  it("an editor deletes a tour without stops: result true and the tour is gone (T-A20)", async () => {
    const api = await startTestApi();
    const tour = await getFactories().tour({
      ownerId: getBaseline().users.contributor.id,
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      TOUR_DELETE,
      { id: tour.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.tourDelete).toEqual({ result: true });
    expect(
      await testDb().tour.findUnique({ where: { id: tour.id } })
    ).toBeNull();
  });

  it("a contributor deletes an own tour without stops but not another owner's tour (still present) (T-A20)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const base = getBaseline();
    const own = await f.tour({
      ownerId: base.users.contributor.id,
      status: DRAFT,
    });
    const foreign = await f.tour({
      ownerId: base.users.editor.id,
      status: DRAFT,
    });
    const contributor = await api.loginAs("contributor");

    const denied = await api.gql<ToursData>(
      TOUR_DELETE,
      { id: foreign.id },
      { as: contributor }
    );
    expect(denied.errors?.length ?? 0).toBeGreaterThan(0);
    expect(denied.data ?? null).toBeNull();
    expect(
      await testDb().tour.findUnique({ where: { id: foreign.id } })
    ).not.toBeNull();

    const ok = await api.gql<ToursData>(
      TOUR_DELETE,
      { id: own.id },
      { as: contributor }
    );
    expect(ok.errors).toBeUndefined();
    expect(ok.data?.tourDelete).toEqual({ result: true });
    expect(
      await testDb().tour.findUnique({ where: { id: own.id } })
    ).toBeNull();
  });

  it("tourDelete of a tour that still has stops is refused; the tour and its stops are unchanged (T-A21)", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithTwoStops();
    const before = await testDb().tour.findUnique({
      where: { id: tour.id },
      include: { tourStops: { orderBy: { id: "asc" } } },
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      TOUR_DELETE,
      { id: tour.id },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data ?? null).toBeNull();
    const after = await testDb().tour.findUnique({
      where: { id: tour.id },
      include: { tourStops: { orderBy: { id: "asc" } } },
    });
    expect(after).toEqual(before);
    expect(after?.tourStops.map((s) => s.id)).toEqual(stops.map((s) => s.id));
  });

  it("the tourDelete refusal names the stops the tour still has (T-A22)", async () => {
    const api = await startTestApi();
    const { tour } = await tourWithTwoStops();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      TOUR_DELETE,
      { id: tour.id },
      { as: editor }
    );
    const message = res.errors?.[0]?.message ?? "";
    expect(message).toContain("still has 2 stops");
    expect(message).not.toContain("terms");
  });

  it("tourDelete and tourUpdate of an unknown id (editor) answer with a GraphQL error and no data (T-A23)", async () => {
    const api = await startTestApi();
    const tour = await getFactories().tour();
    const form = await formStateOf(tour.id);
    const editor = await api.loginAs("editor");
    const unknown = tour.id + 1000;

    const del = await api.gql<ToursData>(
      TOUR_DELETE,
      { id: unknown },
      { as: editor }
    );
    expect(del.errors?.length ?? 0).toBeGreaterThan(0);
    expect(del.data ?? null).toBeNull();

    const upd = await api.gql<ToursData>(
      TOUR_UPDATE,
      {
        id: unknown,
        data: updatePayload({ ...form, slug: { de: "neu", en: "new" } }),
      },
      { as: editor }
    );
    expect(upd.errors?.length ?? 0).toBeGreaterThan(0);
    expect(upd.data ?? null).toBeNull();
    expect(await testDb().tour.count()).toBe(1);
  });
});
