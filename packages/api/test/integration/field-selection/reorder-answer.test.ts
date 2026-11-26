/**
 * `tourReorderTourStops` answers the tour as the reorder left it, with the relations the
 * mutation selects loaded: the hero image and the stop count, or the id alone.
 * What the reorder stores and the order of the stops is pinned by tour-stops/tour-stop-order.test.ts.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { tourWithStops } from "./helpers";

const reorder = (selection: string) => `
  mutation ($id: Int!, $data: [TourStopOrderInput]!) {
    tourReorderTourStops(id: $id, data: $data) { ${selection} }
  }
`;

async function reorderedTour() {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  const setup = await tourWithStops(3);
  const [a, b, c] = setup.stops;
  const variables = {
    id: setup.tour.id,
    data: [
      { id: c, number: 1 },
      { id: a, number: 2 },
      { id: b, number: 3 },
    ],
  };
  return { api, as: { as: editor }, setup, variables };
}

describe("tourReorderTourStops: what the answer loads", () => {
  it("heroImage and tourStopCount selected answer the hero image and the count", async () => {
    const { api, as, setup, variables } = await reorderedTour();

    const res = await api.gql(
      reorder("id heroImage { id } tourStopCount"),
      variables,
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tourReorderTourStops: {
        id: setup.tour.id,
        heroImage: { id: setup.heroImageId },
        tourStopCount: 3,
      },
    });
  });

  it("the stops selected answer the new order", async () => {
    const { api, as, setup, variables } = await reorderedTour();
    const [a, b, c] = setup.stops;

    const res = await api.gql(
      reorder("tourStops { id number }"),
      variables,
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tourReorderTourStops: {
        tourStops: [
          { id: c, number: 1 },
          { id: a, number: 2 },
          { id: b, number: 3 },
        ],
      },
    });
  });

  it("the id alone answers the id", async () => {
    const { api, as, setup, variables } = await reorderedTour();

    const res = await api.gql(reorder("id"), variables, as);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ tourReorderTourStops: { id: setup.tour.id } });
  });
});
