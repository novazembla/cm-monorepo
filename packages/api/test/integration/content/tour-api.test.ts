/**
 * Characterisation of the tour and tour stop API (`tours`, `tour`, `tourStopRead`,
 * `tourCreate/Update/ReorderTourStops/Delete`, `tourStopCreate/Update/Delete`) through GraphQL:
 * what each field answers with every output field selected, who is refused and with what, and that
 * a refused caller changes nothing (join tables included). Written against the Nexus schema and
 * kept unchanged across the move to Pothos: the answers must not change.
 */
import type { ListData, OneData, Row } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus, TOUR_PATH } from "../../support/factories";
import {
  createPayload as tourCreatePayload,
  formStateOf as tourFormStateOf,
  updatePayload as tourUpdatePayload,
} from "../tours-api/documents";
import {
  createPayload as stopCreatePayload,
  updatePayload as stopUpdatePayload,
} from "../tour-stops/documents";

// the first call of a file decides the site config: a page size of 2 for every test of this file
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];
const REFRESH = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];

const STOP_FIELDS = `id tourId locationId number title teaser description metaDesc createdAt updatedAt
  heroImage { id }
  images { id }
  location { id title }
  tour { id }`;
const TOUR_FIELDS = `id ownerId title slug teaser description metaDesc duration distance path status createdAt updatedAt orderNumber tourStopCount
  heroImage { id }
  tourStops { ${STOP_FIELDS} }
  modules { id }`;
const topLevel = (fields: string) =>
  fields
    .replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "")
    .split(/\s+/)
    .filter(Boolean);

const TOURS = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  tours(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { totalCount tours { ${TOUR_FIELDS} } }
}`;
const TOUR = `query ($id: Int, $slug: String) { tour(id: $id, slug: $slug) { ${TOUR_FIELDS} } }`;
const TOUR_STOP_READ = `query ($id: Int!) { tourStopRead(id: $id) { ${STOP_FIELDS} } }`;

const TOUR_CREATE =
  "mutation ($data: TourUpsertInput!) { tourCreate(data: $data) { id title slug status orderNumber ownerId } }";
const TOUR_UPDATE =
  "mutation ($id: Int!, $data: TourUpsertInput!) { tourUpdate(id: $id, data: $data) { id title slug status } }";
const TOUR_REORDER =
  "mutation ($id: Int!, $data: [TourStopOrderInput]!) { tourReorderTourStops(id: $id, data: $data) { id } }";
const TOUR_DELETE = "mutation ($id: Int!) { tourDelete(id: $id) { result } }";
const STOP_CREATE =
  "mutation ($data: TourStopCreateInput!) { tourStopCreate(data: $data) { id tourId locationId number title } }";
const STOP_UPDATE =
  "mutation ($id: Int!, $data: TourStopUpdateInput!) { tourStopUpdate(id: $id, data: $data) { id title number } }";
const STOP_DELETE =
  "mutation ($id: Int!) { tourStopDelete(id: $id) { result } }";

/** Every row of the module's tables and of all implicit join tables (names start with an underscore). */
const snapshot = async () => {
  const db = testDb();
  const joins = await db.$queryRaw<{ table_name: string }[]>`
    select table_name from information_schema.tables where table_schema = current_schema() and table_name like '\\_%' escape '\\' order by table_name`;
  const out: Record<string, unknown> = {
    tours: await db.tour.findMany({ orderBy: { id: "asc" } }),
    tourStops: await db.tourStop.findMany({ orderBy: { id: "asc" } }),
  };
  for (const { table_name } of joins)
    out[table_name] = await db.$queryRawUnsafe(
      `select to_jsonb(t) as r from "${table_name}" t order by 1`
    );
  return out;
};

/** A tour with two stops, one at an unpublished location. */
async function tourWithStops(ownerId?: number) {
  const f = getFactories();
  const published = await f.location({ title: "Offen" });
  const draft = await f.location({
    title: "Entwurf",
    status: PublishStatus.DRAFT,
  });
  const tour = await f.tour({
    ownerId,
    title: { de: "Rundgang", en: "Walk" },
    teaser: { de: "Kurz", en: "Short" },
    duration: { de: "2h", en: "2h" },
    distance: { de: "3km", en: "3km" },
    orderNumber: 4,
    metaDesc: { de: "Meta", en: "Meta en" },
    path: TOUR_PATH,
    heroImage: true,
  });
  const a = await f.tourStop({
    tourId: tour.id,
    locationId: published.id,
    ownerFromTour: true,
    number: 1,
    title: { de: "Halt A", en: "Stop A" },
    heroImage: true,
    images: 1,
  });
  const b = await f.tourStop({
    tourId: tour.id,
    locationId: draft.id,
    ownerFromTour: true,
    number: 2,
    title: "Halt B",
  });
  return { tour, published, draft, stops: [a, b] };
}

describe("reading tours", () => {
  it("tours answers the page with every tour field; the public sees only the stops at published locations", async () => {
    const api = await startApi();
    const { tour, published, stops } = await tourWithStops();

    const res = await api.gql(TOURS, { where: { id: tour.id } });
    const resData = expectData<ListData<"tours", { tourStops: Row[] }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.tours.totalCount).toBe(1);
    const [row] = resData.tours.tours;
    expect(row).toMatchObject({
      id: tour.id,
      title: { de: "Rundgang", en: "Walk" },
      teaser: { de: "Kurz", en: "Short" },
      duration: { de: "2h", en: "2h" },
      distance: { de: "3km", en: "3km" },
      status: PublishStatus.PUBLISHED,
      orderNumber: 4,
      tourStopCount: 1,
      metaDesc: { de: "Meta", en: "Meta en" },
      path: TOUR_PATH,
      heroImage: { id: tour.heroImage?.id },
    });
    expect(row.slug).toEqual({
      de: expect.any(String),
      en: expect.any(String),
    });
    expect(row.tourStops).toHaveLength(1);
    expect(row.tourStops[0]).toMatchObject({
      id: stops[0].id,
      number: 1,
      title: { de: "Halt A", en: "Stop A" },
    });
    expect(row.modules).toBeNull();
    expect(row.tourStops[0].locationId).toBe(published.id);
    expect(row.tourStops[0].heroImage).toEqual({ id: stops[0].heroImage?.id });
    // the tour list does not include the gallery images of a stop; tourStopRead does
    expect(row.tourStops[0].images).toBeNull();
    expect(Object.keys(row)).toEqual(topLevel(TOUR_FIELDS));
  });

  it("an editor sees all stops and the stop count of the tour", async () => {
    const api = await startApi();
    const { tour } = await tourWithStops();
    const editor = await api.loginAs("editor");

    const res = await api.gql(TOUR, { id: tour.id }, { as: editor });
    const resData =
      expectData<OneData<"tour", { tourStops: { number: number }[] }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.tour.tourStopCount).toBe(2);
    expect(
      resData.tour.tourStops.map((s: { number: number }) => s.number)
    ).toEqual([1, 2]);
    expect(Object.keys(resData.tour)).toEqual(topLevel(TOUR_FIELDS));
  });

  it("tours pages and uses the configured page size; tour answers by id and slug", async () => {
    const api = await startApi();
    const f = getFactories();
    const a = await f.tour({});
    await f.tour({});
    await f.tour({});

    const page = await api.gql("query { tours { totalCount tours { id } } }");
    const pageData = expectData<ListData<"tours">>(page);
    expect(pageData.tours.totalCount).toBe(3);
    expect(pageData.tours.tours).toHaveLength(2);
    const empty = await api.gql(TOURS, { where: { id: 999999 } });
    const emptyData = expectData<ListData<"tours">>(empty);
    expect(emptyData.tours).toEqual({ totalCount: 0, tours: [] });

    const byId = await api.gql(TOUR, { id: a.id });
    const byIdData =
      expectData<OneData<"tour", { slug: { de: string } }>>(byId);
    const bySlug = await api.gql(TOUR, { slug: byIdData.tour.slug.de });
    const bySlugData = expectData<OneData<"tour">>(bySlug);
    expect(bySlug.errors).toBeUndefined();
    expect(bySlugData.tour).toEqual(byIdData.tour);
  });

  it("tourStopRead answers the stop with every field", async () => {
    const api = await startApi();
    const { tour, published, stops } = await tourWithStops();

    const res = await api.gql(TOUR_STOP_READ, { id: stops[0].id });
    const resData = expectData<OneData<"tourStopRead">>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.tourStopRead).toMatchObject({
      id: stops[0].id,
      tourId: tour.id,
      number: 1,
      title: { de: "Halt A", en: "Stop A" },
      location: { id: published.id, title: { de: "Offen" } },
      tour: { id: tour.id },
      locationId: published.id,
      heroImage: { id: stops[0].heroImage?.id },
      images: stops[0].images.map((i) => ({ id: i.id })),
    });
    expect(Object.keys(resData.tourStopRead)).toEqual(topLevel(STOP_FIELDS));
  });

  it("tours is open to every caller, tour and tourStopRead to anyone but a refresh-only caller", async () => {
    const api = await startApi();
    const { tour, stops } = await tourWithStops();
    const user = await api.loginAs("user");
    const editor = await api.loginAs("editor");
    const docs = [
      { name: "tours", doc: "query { tours { totalCount } }", refused: false },
      {
        name: "tour",
        doc: `query { tour(id: ${tour.id}) { id } }`,
        refused: true,
      },
      {
        name: "tourStopRead",
        doc: `query { tourStopRead(id: ${stops[0].id}) { id } }`,
        refused: true,
      },
    ];

    for (const c of docs) {
      expect(
        (await api.gql(c.doc)).errors,
        `${c.name} anonymous`
      ).toBeUndefined();
      expect(
        (await api.gql(c.doc, {}, { as: user })).errors,
        `${c.name} user`
      ).toBeUndefined();
      const refresh = await api.gql(
        c.doc,
        {},
        { cookie: editor.refreshCookie }
      );
      if (c.refused) {
        expect(refresh.errors, `${c.name} refresh`).toEqual(REFRESH);
        expect(
          Object.values(refresh.data ?? {}).every((v) => v === null),
          `${c.name} refresh`
        ).toBe(true);
      } else {
        expect(refresh.errors, `${c.name} refresh`).toBeUndefined();
      }
    }
  });
});

describe("writing tours and tour stops (editor)", () => {
  it("tourCreate stores the tour and answers it", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const data = tourCreatePayload({
      ownerId: editor.user.id,
      title: { de: "Neu", en: "New" },
      slug: { de: "neu", en: "new" },
      orderNumber: 3,
    });

    const res = await api.gql(TOUR_CREATE, { data }, { as: editor });
    const resData = expectData<OneData<"tourCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.tourCreate).toMatchObject({
      title: { de: "Neu", en: "New" },
      slug: { de: "neu", en: "new" },
      status: PublishStatus.DRAFT,
      orderNumber: 3,
      ownerId: editor.user.id,
    });
    expect(
      await testDb().tour.findUnique({ where: { id: resData.tourCreate.id } })
    ).toMatchObject({ title_de: "Neu", orderNumber: 3 });
  });

  it("tourUpdate changes the tour and answers it; tourDelete removes a tour without stops and answers result true", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const tour = await getFactories().tour({});

    const upd = await api.gql(
      TOUR_UPDATE,
      {
        id: tour.id,
        data: tourUpdatePayload({
          ...(await tourFormStateOf(tour.id)),
          title: { de: "Geändert", en: "Changed" },
        }),
      },
      { as: editor }
    );
    const updData = expectData<OneData<"tourUpdate">>(upd);
    expect(upd.errors).toBeUndefined();
    expect(updData.tourUpdate).toMatchObject({
      id: tour.id,
      title: { de: "Geändert", en: "Changed" },
    });

    const del = await api.gql(TOUR_DELETE, { id: tour.id }, { as: editor });
    const delData = expectData<OneData<"tourDelete">>(del);
    expect(del.errors).toBeUndefined();
    expect(delData.tourDelete).toEqual({ result: true });
    expect(
      await testDb().tour.findUnique({ where: { id: tour.id } })
    ).toBeNull();
  });

  it("tourReorderTourStops stores the numbers sent and answers the tour", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { tour, stops } = await tourWithStops();

    const res = await api.gql(
      TOUR_REORDER,
      {
        id: tour.id,
        data: [
          { id: stops[0].id, number: 2 },
          { id: stops[1].id, number: 1 },
        ],
      },
      { as: editor }
    );
    const resData =
      expectData<OneData<"tourReorderTourStops", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.tourReorderTourStops.id).toBe(tour.id);
    const rows = await testDb().tourStop.findMany({
      where: { tourId: tour.id },
      orderBy: { id: "asc" },
    });
    expect(rows.map((r) => r.number)).toEqual([2, 1]);
  });

  it("tourStopCreate, tourStopUpdate and tourStopDelete store, change and remove the stop", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const tour = await f.tour({});
    const loc = await f.location({});

    const created = await api.gql(
      STOP_CREATE,
      { data: stopCreatePayload(tour.id, loc.id, "Neu") },
      { as: editor }
    );
    const createdData =
      expectData<OneData<"tourStopCreate", { id: number }>>(created);
    expect(created.errors).toBeUndefined();
    expect(createdData.tourStopCreate).toMatchObject({
      tourId: tour.id,
      title: { de: "Neu", en: "Neu" },
    });
    const id = createdData.tourStopCreate.id;

    const updated = await api.gql(
      STOP_UPDATE,
      { id, data: stopUpdatePayload({ title: "Anders", locationId: loc.id }) },
      { as: editor }
    );
    const updatedData =
      expectData<OneData<"tourStopUpdate", { id: number }>>(updated);
    expect(updated.errors).toBeUndefined();
    expect(updatedData.tourStopUpdate).toMatchObject({
      id,
      title: { de: "Anders", en: "Anders" },
    });
    expect(
      (await testDb().tourStop.findUnique({ where: { id } }))?.title_de
    ).toBe("Anders");

    const deleted = await api.gql(STOP_DELETE, { id }, { as: editor });
    const deletedData = expectData<OneData<"tourStopDelete">>(deleted);
    expect(deleted.errors).toBeUndefined();
    expect(deletedData.tourStopDelete).toEqual({ result: true });
    expect(await testDb().tourStop.findUnique({ where: { id } })).toBeNull();
  });
});

describe("refusals of the writes", () => {
  const cases = (
    tourId: number,
    stopId: number,
    locationId: number,
    ownerId: number
  ) => [
    {
      name: "tourCreate",
      doc: TOUR_CREATE,
      vars: {
        data: tourCreatePayload({
          ownerId,
          title: { de: "X" },
          slug: { de: "x" },
        }),
      },
    },
    {
      name: "tourUpdate",
      doc: TOUR_UPDATE,
      vars: {
        id: tourId,
        data: tourCreatePayload({
          ownerId,
          title: { de: "X" },
          slug: { de: "x" },
        }),
      },
    },
    {
      name: "tourReorderTourStops",
      doc: TOUR_REORDER,
      vars: {
        id: tourId,
        data: [
          { id: stopId, number: 1 },
          { id: stopId, number: 2 },
        ],
      },
    },
    { name: "tourDelete", doc: TOUR_DELETE, vars: { id: tourId } },
    {
      name: "tourStopCreate",
      doc: STOP_CREATE,
      vars: { data: stopCreatePayload(tourId, locationId, "X") },
    },
    {
      name: "tourStopUpdate",
      doc: STOP_UPDATE,
      vars: { id: stopId, data: stopUpdatePayload({ title: "X", locationId }) },
    },
    { name: "tourStopDelete", doc: STOP_DELETE, vars: { id: stopId } },
  ];

  it.each(["anonymous", "user"] as const)(
    "%s is refused every write with Access Denied / FORBIDDEN and nothing is written",
    async (caller) => {
      const api = await startApi();
      const { tour, published, stops } = await tourWithStops();
      const session =
        caller === "anonymous" ? undefined : await api.loginAs("user");
      const before = await snapshot();

      for (const c of cases(
        tour.id,
        stops[0].id,
        published.id,
        getBaseline().users.contributor.id
      )) {
        const res = await api.gql(
          c.doc,
          c.vars,
          session ? { as: session } : {}
        );
        expect(res.errors, c.name).toEqual(FORBIDDEN);
        expect(res.data ?? null, c.name).toBeNull();
      }

      expect(await snapshot()).toEqual(before);
    }
  );

  it("a caller with only a refresh cookie is told to refresh (UNAUTHENTICATED) on every write and nothing is written", async () => {
    const api = await startApi();
    const { tour, published, stops } = await tourWithStops();
    const session = await api.loginAs("editor");
    const before = await snapshot();

    for (const c of cases(
      tour.id,
      stops[0].id,
      published.id,
      session.user.id
    )) {
      const res = await api.gql(c.doc, c.vars, {
        cookie: session.refreshCookie,
      });
      expect(res.errors, c.name).toEqual(REFRESH);
      expect(res.data ?? null, c.name).toBeNull();
    }

    expect(await snapshot()).toEqual(before);
  });
});
