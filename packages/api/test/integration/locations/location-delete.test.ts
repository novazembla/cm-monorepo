/**
 * `locationDelete`: what is removed with the location, access per role, and what must happen
 * to its images and to the tour stops that use it.
 *
 * The images of a deleted location are covered by `housekeeping/content-delete-images.test.ts`.
 */
import type { LocationsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { locationDeleteMutationGQL } from "./documents";

describe("locationDelete", () => {
  it("an editor deletes a location as the admin app sends it: result true; location and its term, primary term and event links gone; its events still exist (L-A37)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst"],
      collectPrimaryTerm: true,
    });
    const kunst = tax.terms[0].id;
    const loc = await f.location({
      ownerId: base.users.contributor.id,
      terms: [kunst],
      primaryTerms: [kunst],
    });
    const ev = await f.event({ locationIds: [loc.id] });
    const editor = await api.loginAs("editor");

    // useDeleteByIdButton sends { id, scope }; scope is not declared by the core document
    const res = await api.gql<LocationsData>(
      locationDeleteMutationGQL,
      { id: loc.id, scope: "backend" },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.locationDelete).toEqual({ result: true });

    expect(
      await testDb().location.findUnique({ where: { id: loc.id } })
    ).toBeNull();
    const term = await testDb().term.findUnique({
      where: { id: kunst },
      include: { locations: true, primaryTermsLocations: true },
    });
    expect(term).not.toBeNull();
    expect(term?.locations).toEqual([]);
    expect(term?.primaryTermsLocations).toEqual([]);
    const event = await testDb().event.findUnique({
      where: { id: ev.id },
      include: { locations: true },
    });
    expect(event).not.toBeNull();
    expect(event?.locations).toEqual([]);
  });

  it("a contributor cannot delete a foreign location (still present) but deletes an own one (L-A38)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const foreign = await f.location({ ownerId: base.users.editor.id });
    const own = await f.location({ ownerId: base.users.contributor.id });
    const contributor = await api.loginAs("contributor");

    const denied = await api.gql<LocationsData>(
      locationDeleteMutationGQL,
      { id: foreign.id, scope: "backend" },
      { as: contributor }
    );
    expect(denied.errors?.length ?? 0).toBeGreaterThan(0);
    expect(denied.data ?? null).toBeNull();
    expect(
      await testDb().location.findUnique({ where: { id: foreign.id } })
    ).not.toBeNull();

    const ok = await api.gql<LocationsData>(
      locationDeleteMutationGQL,
      { id: own.id, scope: "backend" },
      { as: contributor }
    );
    expect(ok.errors).toBeUndefined();
    expect(ok.data?.locationDelete).toEqual({ result: true });
    expect(
      await testDb().location.findUnique({ where: { id: own.id } })
    ).toBeNull();
  });

  it("locationDelete of a location used by a tour stop is refused; location and tour stop stay unchanged (L-A47)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const tour = await f.tour({ status: PublishStatus.PUBLISHED });
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      number: 1,
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<LocationsData>(
      locationDeleteMutationGQL,
      { id: loc.id, scope: "backend" },
      { as: editor }
    );
    expect({
      refused: (res.errors?.length ?? 0) > 0,
      location:
        (await testDb().location.findUnique({ where: { id: loc.id } }))?.id ??
        null,
      stop:
        (await testDb().tourStop.findUnique({ where: { id: stop.id } }))
          ?.locationId ?? null,
    }).toEqual({ refused: true, location: loc.id, stop: loc.id });
  });

  it("a contributor's locationDelete of an own location used in an editor's published tour is refused; the editor's tour stop stays (L-A47)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const own = await f.location({ ownerId: base.users.contributor.id });
    const tour = await f.tour({
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
    });
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: own.id,
      number: 1,
      ownerId: base.users.editor.id,
    });
    const contributor = await api.loginAs("contributor");

    await api.gql<LocationsData>(
      locationDeleteMutationGQL,
      { id: own.id, scope: "backend" },
      { as: contributor }
    );
    expect({
      location:
        (await testDb().location.findUnique({ where: { id: own.id } }))?.id ??
        null,
      stop:
        (await testDb().tourStop.findUnique({ where: { id: stop.id } }))
          ?.locationId ?? null,
    }).toEqual({ location: own.id, stop: own.id });
  });
});
