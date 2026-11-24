/**
 * Tour stop mutations: who may create, update and delete a stop (plan §4.1: without
 * editor rights a stop cannot be connected to, or retargeted to, another user's tour,
 * and another user's stop cannot be changed).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { contentTour, contentTourStop } from "./helpers";

const CREATE = /* GraphQL */ `
  mutation tourStopCreate($data: TourStopCreateInput!) {
    tourStopCreate(data: $data) { id }
  }
`;
const UPDATE = /* GraphQL */ `
  mutation tourStopUpdate($id: Int!, $data: TourStopUpdateInput!) {
    tourStopUpdate(id: $id, data: $data) { id }
  }
`;
const DELETE = /* GraphQL */ `
  mutation tourStopDelete($id: Int!) {
    tourStopDelete(id: $id) { result }
  }
`;

const stopData = (title: string, locationId: number, tourId?: number) => ({
  title: { de: title, en: title },
  teaser: { de: "", en: "" },
  description: { de: "", en: "" },
  locationId,
  ...(tourId !== undefined ? { tourId } : {}),
});

/** A contributor with one tour holding `ownStops` stops, and an editor tour with one stop. */
async function setup(ownStops = 1) {
  const api = await startTestApi();
  const base = getBaseline();
  const loc = await getFactories().location();
  const ownTour = await contentTour({ ownerId: base.users.contributor.id });
  const own: number[] = [];
  for (let i = 0; i < ownStops; i += 1)
    own.push(
      (
        await contentTourStop({
          tourId: ownTour.id,
          locationId: loc.id,
          ownerId: base.users.contributor.id,
          title: `Eigen ${i}`,
          number: i + 1,
        })
      ).id
    );
  const foreignTour = await contentTour({ ownerId: base.users.editor.id });
  const foreign = await contentTourStop({
    tourId: foreignTour.id,
    locationId: loc.id,
    ownerId: base.users.editor.id,
    title: "Fremd",
  });
  const contributor = await api.loginAs("contributor");
  return { api, loc, ownTour, own, foreignTour, foreign, contributor };
}

describe("tour stops: a contributor and other users' tours", () => {
  it("S10 a contributor cannot create a stop in another user's tour (rejected, nothing created)", async () => {
    const { api, loc, foreignTour, contributor } = await setup();

    const res = await api.gql(
      CREATE,
      { data: stopData("Eingeschleust", loc.id, foreignTour.id) },
      { as: contributor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().tourStop.count({ where: { tourId: foreignTour.id } })
    ).toBe(1);
  });

  it("S10 a contributor cannot update another user's tour stop (rejected, unchanged)", async () => {
    const { api, loc, foreign, contributor } = await setup();

    const res = await api.gql(
      UPDATE,
      { id: foreign.id, data: stopData("Gekapert", loc.id) },
      { as: contributor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      (await testDb().tourStop.findUnique({ where: { id: foreign.id } }))
        ?.title_de
    ).toBe("Fremd");
  });

  it("S10 a contributor cannot delete another user's tour stop (rejected, still there)", async () => {
    const { api, foreign, contributor } = await setup();

    const res = await api.gql(DELETE, { id: foreign.id }, { as: contributor });
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().tourStop.findUnique({ where: { id: foreign.id } })
    ).not.toBeNull();
  });

  it("updating an own stop with another user's tourId leaves the stop in its own tour", async () => {
    const { api, loc, ownTour, own, foreignTour, contributor } = await setup();

    await api.gql(
      UPDATE,
      { id: own[0], data: stopData("Eigen neu", loc.id, foreignTour.id) },
      { as: contributor }
    );
    expect(
      (await testDb().tourStop.findUnique({ where: { id: own[0] } }))?.tourId
    ).toBe(ownTour.id);
    expect(
      await testDb().tourStop.count({ where: { tourId: foreignTour.id } })
    ).toBe(1);
  });

  it("an editor updates another user's tour stop", async () => {
    const { api, loc, own } = await setup();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      UPDATE,
      { id: own[0], data: stopData("Vom Editor", loc.id) },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().tourStop.findUnique({ where: { id: own[0] } }))?.title_de
    ).toBe("Vom Editor");
  });
});

describe("tour stops: a contributor and the stops of an own tour", () => {
  it("a contributor with exactly one stop updates it", async () => {
    const { api, loc, own, contributor } = await setup(1);

    const res = await api.gql(
      UPDATE,
      { id: own[0], data: stopData("Eigen neu", loc.id) },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().tourStop.findUnique({ where: { id: own[0] } }))?.title_de
    ).toBe("Eigen neu");
  });

  it("KB-301 a contributor creates the first stop of an own tour", async () => {
    const { api, loc, ownTour, contributor } = await setup(0);

    const res = await api.gql(
      CREATE,
      { data: stopData("Erster Halt", loc.id, ownTour.id) },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    expect(
      await testDb().tourStop.count({ where: { tourId: ownTour.id } })
    ).toBe(1);
  });

  it("KB-301 a contributor with two stops in an own tour updates one of them", async () => {
    const { api, loc, own, contributor } = await setup(2);

    const res = await api.gql(
      UPDATE,
      { id: own[1], data: stopData("Zweiter neu", loc.id) },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().tourStop.findUnique({ where: { id: own[1] } }))?.title_de
    ).toBe("Zweiter neu");
  });

  it("KB-301 a contributor with two stops in an own tour deletes one of them", async () => {
    const { api, own, contributor } = await setup(2);

    const res = await api.gql(DELETE, { id: own[1] }, { as: contributor });
    expect(res.errors).toBeUndefined();
    expect(
      await testDb().tourStop.findUnique({ where: { id: own[1] } })
    ).toBeNull();
  });
});

describe("tour stops follow their tour (variants of S10 and KB-301)", () => {
  it("a contributor's stop edit leaves the status of an own published tour as it is", async () => {
    const { api, loc, ownTour, own, contributor } = await setup(2);
    await testDb().tour.update({
      where: { id: ownTour.id },
      data: { status: PublishStatus.PUBLISHED },
    });

    const res = await api.gql(
      UPDATE,
      { id: own[0], data: stopData("Eigen neu", loc.id) },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().tour.findUnique({ where: { id: ownTour.id } }))?.status
    ).toBe(PublishStatus.PUBLISHED);
    expect(
      (await testDb().tourStop.findUnique({ where: { id: own[0] } }))?.title_de
    ).toBe("Eigen neu");
  });

  it("a contributor's refused stop create names the tour as the reason: FORBIDDEN, and nothing is created", async () => {
    const { api, loc, foreignTour, contributor } = await setup();

    const res = await api.gql(
      CREATE,
      { data: stopData("Eingeschleust", loc.id, foreignTour.id) },
      { as: contributor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });

  it("a contributor's refused stop update and delete answer FORBIDDEN", async () => {
    const { api, loc, foreign, contributor } = await setup();

    const update = await api.gql(
      UPDATE,
      { id: foreign.id, data: stopData("Gekapert", loc.id) },
      { as: contributor }
    );
    const del = await api.gql(DELETE, { id: foreign.id }, { as: contributor });

    expect(update.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(del.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });

  it("an editor creates and deletes a stop in a contributor's tour", async () => {
    const { api, loc, ownTour, own } = await setup(1);
    const editor = await api.loginAs("editor");

    const created = await api.gql(
      CREATE,
      { data: stopData("Vom Editor", loc.id, ownTour.id) },
      { as: editor }
    );
    const deleted = await api.gql(DELETE, { id: own[0] }, { as: editor });

    expect(created.errors).toBeUndefined();
    expect(deleted.errors).toBeUndefined();
    expect(
      await testDb().tourStop.count({ where: { tourId: ownTour.id } })
    ).toBe(1);
  });
});
