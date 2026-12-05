/**
 * Tour stop create, update and delete with the payloads the admin sends (CreateTourStop.tsx,
 * UpdateTourStop.tsx). Normal mutations run as editor; the contributor case uses a contributor
 * whose own tours hold exactly one stop, so the stop mutations' authorise step lets them through.
 */
import { expectData } from "../../support/graphql-result";
import type { ToursData } from "../tours-api/types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import {
  CREATE_STOP,
  DELETE_STOP,
  UPDATE_STOP,
  createPayload,
  storedNumbers,
  updatePayload,
} from "./documents";

const WORD = "Kiezgeheimnis";

async function tourWithStops(count: number, ownerId?: number) {
  const f = getFactories();
  const loc = await f.location({ title: "Halteort" });
  const tour = await f.tour({ ownerId });
  const stops = [];
  for (let k = 0; k < count; k += 1)
    stops.push(
      await f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        ownerFromTour: true,
        numberByCount: true,
        title: `Halt ${k + 1}`,
      })
    );
  return { loc, tour, stops };
}

describe("tourStopCreate", () => {
  it("an editor creates a stop with the CreateTourStop payload: in the tour, owned by the tour's owner, at the location, appended last (T-S6)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const { tour, stops } = await tourWithStops(2, base.users.contributor.id);
    const target = await getFactories().location({ title: "Neuer Ort" });
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      CREATE_STOP,
      { data: createPayload(tour.id, target.id, "Neuer Halt") },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const id = expectData<ToursData>(res).tourStopCreate.id;
    expect(await testDb().tourStop.findUnique({ where: { id } })).toMatchObject(
      {
        tourId: tour.id,
        ownerId: base.users.contributor.id,
        locationId: target.id,
        title_de: "Neuer Halt",
        teaser_de: "Neuer Halt Intro",
        number: 3,
      }
    );
    expect(await storedNumbers(tour.id)).toEqual({
      [stops[0].id]: 1,
      [stops[1].id]: 2,
      [id]: 3,
    });
  });

  it("tourStopCreate with an unknown tourId answers an error and writes nothing (T-S7)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      CREATE_STOP,
      { data: createPayload(999999, loc.id, "Ins Leere") },
      { as: editor }
    );

    expect(res.errors?.[0]?.message).toBe("Not found");
    expect(res.data?.tourStopCreate ?? null).toBeNull();
    expect(await testDb().tourStop.count()).toBe(0);
  });
});

describe("tourStopUpdate", () => {
  it("an editor saves the UpdateTourStop payload with hero image, gallery images and a new location; the number stays (T-S9)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const { tour, stops } = await tourWithStops(3);
    const target = await f.location({ title: "Anderer Ort" });
    const hero = await f.image({ ownerId: base.users.editor.id });
    const g1 = await f.image({ ownerId: base.users.editor.id });
    const g2 = await f.image({ ownerId: base.users.editor.id });
    const editor = await api.loginAs("editor");

    const data = updatePayload({
      title: "Halt neu",
      locationId: target.id,
      heroImage: {
        id: hero.id,
        alt: "Blick",
        credits: "Foto",
        cropPosition: 3,
      },
      images: [
        { id: g2.id, alt: "Zwei", credits: "C2" },
        { id: g1.id, alt: "Eins", credits: "C1" },
      ],
    });
    const res = await api.gql<ToursData>(
      UPDATE_STOP,
      { id: stops[1].id, data },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().tourStop.findUnique({
      where: { id: stops[1].id },
      include: { heroImage: true, images: { orderBy: { orderNumber: "asc" } } },
    });
    expect(row).toMatchObject({
      title_de: "Halt neu",
      teaser_en: "Halt neu Intro",
      locationId: target.id,
      tourId: tour.id,
      number: 2,
    });
    expect(row?.heroImage).toMatchObject({
      id: hero.id,
      alt_de: "Blick",
      credits_en: "Foto",
      cropPosition: 3,
    });
    expect(row?.images.map((i) => [i.id, i.orderNumber, i.alt_de])).toEqual([
      [g2.id, 0, "Zwei"],
      [g1.id, 1, "Eins"],
    ]);
    expect(await storedNumbers(tour.id)).toEqual({
      [stops[0].id]: 1,
      [stops[1].id]: 2,
      [stops[2].id]: 3,
    });
  });

  it("a tour stop update without metaDesc keeps the stored metaDesc words in fullText (T-S11)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const tour = await f.tour();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      ownerFromTour: true,
      numberByCount: true,
      title: "Halt",
      metaDesc: { de: WORD, en: "" },
    });
    const editor = await api.loginAs("editor");

    const { metaDesc: _omitted, ...data } = updatePayload({
      title: "Halt neu",
      locationId: loc.id,
    });
    const res = await api.gql<ToursData>(
      UPDATE_STOP,
      { id: stop.id, data },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const after = await testDb().tourStop.findUnique({
      where: { id: stop.id },
    });
    expect(after?.metaDesc_de).toBe(WORD);
    expect(after?.fullText ?? "").toContain(WORD);
  });
});

describe("tourStopUpdate: relation inputs of an own stop (contributor)", () => {
  async function ownStopAndForeignImage() {
    const base = getBaseline();
    const f = getFactories();
    const { loc, stops } = await tourWithStops(1, base.users.contributor.id);
    const foreign = await f.image({
      ownerId: base.users.editor.id,
      alt: { de: "Original", en: "Original" },
    });
    const before = await testDb().image.findUnique({
      where: { id: foreign.id },
    });
    return { loc, stop: stops[0], foreign, before };
  }

  it("a contributor cannot rewrite another user's image through the images input of an own tour stop (T-S10)", async () => {
    const api = await startTestApi();
    const { loc, stop, foreign, before } = await ownStopAndForeignImage();
    const contributor = await api.loginAs("contributor");

    const data = {
      ...updatePayload({ title: "Eigener Halt", locationId: loc.id }),
      images: {
        set: [{ id: foreign.id }],
        update: [
          {
            where: { id: foreign.id },
            data: {
              alt_de: "Gekapert",
              status: ImageStatus.DELETED,
              meta: { originalFilePath: "/tmp/elsewhere.jpg" },
            },
          },
        ],
      },
    };
    await api.gql<ToursData>(
      UPDATE_STOP,
      { id: stop.id, data },
      { as: contributor }
    );

    const after = await testDb().image.findUnique({
      where: { id: foreign.id },
    });
    expect({
      status: after?.status,
      alt_de: after?.alt_de,
      meta: after?.meta,
    }).toEqual({
      status: before?.status,
      alt_de: before?.alt_de,
      meta: before?.meta,
    });
  });

  it("a contributor cannot rewrite another user's image through the hero image input of an own tour stop (T-S10)", async () => {
    const api = await startTestApi();
    const { loc, stop, foreign, before } = await ownStopAndForeignImage();
    const contributor = await api.loginAs("contributor");

    const data = {
      ...updatePayload({ title: "Eigener Halt", locationId: loc.id }),
      heroImage: {
        connect: { id: foreign.id },
        update: {
          alt_de: "Gekapert",
          status: ImageStatus.DELETED,
          meta: { originalFilePath: "/tmp/elsewhere.jpg" },
        },
      },
    };
    await api.gql<ToursData>(
      UPDATE_STOP,
      { id: stop.id, data },
      { as: contributor }
    );

    const after = await testDb().image.findUnique({
      where: { id: foreign.id },
    });
    expect({
      status: after?.status,
      alt_de: after?.alt_de,
      meta: after?.meta,
    }).toEqual({
      status: before?.status,
      alt_de: before?.alt_de,
      meta: before?.meta,
    });
  });
});

describe("tourStopUpdate: nested operations on the hero image of an own stop (contributor)", () => {
  it("a contributor cannot make themselves administrator through the hero image of an own tour stop (role unchanged)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const { loc, stops } = await tourWithStops(1, base.users.contributor.id);
    const own = await getFactories().image({
      ownerId: base.users.contributor.id,
    });
    const contributor = await api.loginAs("contributor");

    const data = {
      ...updatePayload({ title: "Eigener Halt", locationId: loc.id }),
      heroImage: {
        connect: { id: own.id },
        update: { owner: { update: { role: "administrator" } } },
      },
    };
    const res = await api.gql<ToursData>(
      UPDATE_STOP,
      { id: stops[0].id, data },
      { as: contributor }
    );

    expect(
      (
        await testDb().user.findUnique({
          where: { id: base.users.contributor.id },
        })
      )?.role
    ).toBe("contributor");
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
  });

  it("a contributor saves an own tour stop with hero image, gallery and location in the shapes the admin app sends", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const { loc, stops } = await tourWithStops(1, base.users.contributor.id);
    const hero = await f.image({ ownerId: base.users.contributor.id });
    const g1 = await f.image({ ownerId: base.users.contributor.id });
    const g2 = await f.image({ ownerId: base.users.contributor.id });
    const contributor = await api.loginAs("contributor");

    const data = updatePayload({
      title: "Eigener Halt",
      locationId: loc.id,
      heroImage: {
        id: hero.id,
        alt: "Blick",
        credits: "Foto",
        cropPosition: 1,
      },
      images: [
        { id: g2.id, alt: "Zwei", credits: "C2" },
        { id: g1.id, alt: "Eins", credits: "C1" },
      ],
    });
    const res = await api.gql<ToursData>(
      UPDATE_STOP,
      { id: stops[0].id, data },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().tourStop.findUniqueOrThrow({
      where: { id: stops[0].id },
      include: { images: { orderBy: { orderNumber: "asc" } } },
    });
    expect([row.heroImageId, ...row.images.map((i) => i.id)]).toEqual([
      hero.id,
      g2.id,
      g1.id,
    ]);
  });
});

describe("tourStopDelete", () => {
  it("an editor deletes a stop (T-S12)", async () => {
    const api = await startTestApi();
    const { stops } = await tourWithStops(1);
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      DELETE_STOP,
      { id: stops[0].id },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(expectData<ToursData>(res).tourStopDelete).toEqual({ result: true });
    expect(
      await testDb().tourStop.findUnique({ where: { id: stops[0].id } })
    ).toBeNull();
  });

  it('tourStopDelete of an unknown id answers "Tour stop not found" and deletes nothing (T-S12)', async () => {
    const api = await startTestApi();
    await tourWithStops(2);
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      DELETE_STOP,
      { id: 999999 },
      { as: editor }
    );

    expect(res.errors?.[0]?.message).toBe("Tour stop not found");
    expect(await testDb().tourStop.count()).toBe(2);
  });
});
