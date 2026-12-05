/**
 * `@include` and `@skip` on a relation, on `totalCount`, on a fragment spread and on an inline
 * fragment: a field that stays in the answer is loaded, a field that drops out is absent. The
 * condition is a literal, a variable that is sent, or a variable that is declared and not sent.
 *
 * A variable that is declared without a default and not sent cannot reach the resolvers: a
 * nullable variable is refused when it is used for `if: Boolean!` (validation), and a required
 * variable that is not sent is refused when the variables are read. Both are pinned below.
 */
import type { ListData } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { tourWithStops } from "./helpers";

async function asEditor() {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  return { api, as: { as: editor } };
}

/** The directive with a literal condition, and whether the field stays in the answer. */
const LITERAL: [string, boolean][] = [
  ["@include(if: true)", true],
  ["@include(if: false)", false],
  ["@skip(if: true)", false],
  ["@skip(if: false)", true],
];

/** The directive with the variable `$flag`, the value sent for it, and whether the field stays. */
const WITH_VARIABLE: [string, boolean, boolean][] = [
  ["@include(if: $flag)", true, true],
  ["@include(if: $flag)", false, false],
  ["@skip(if: $flag)", true, false],
  ["@skip(if: $flag)", false, true],
];

/** The directive with `$flag: Boolean = <default>` that is not sent, and whether the field stays. */
const WITH_DEFAULT: [string, boolean, boolean][] = [
  ["@include(if: $flag)", true, true],
  ["@include(if: $flag)", false, false],
  ["@skip(if: $flag)", true, false],
  ["@skip(if: $flag)", false, true],
];

describe("a relation with a literal condition", () => {
  it.each(LITERAL)(
    "tour(id) { heroImage %s { id } }",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      const { tour, heroImageId } = await tourWithStops(1);

      const res = await api.gql(
        `query ($id: Int!) { tour(id: $id) { heroImage ${directive} { id } } }`,
        { id: tour.id },
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tour: stays ? { heroImage: { id: heroImageId } } : {},
      });
    }
  );

  it.each(LITERAL)(
    "tours { tours { tourStops %s { id } } }",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      const { stops } = await tourWithStops(2);

      const res = await api.gql(
        `query { tours { tours { id tourStops ${directive} { id } } } }`,
        {},
        as
      );
      const resData =
        expectData<
          ListData<
            "tours",
            { tourStops: { id: number }[]; tourStopCount: number }
          >
        >(res);

      expect(res.errors).toBeUndefined();
      const [item] = resData.tours.tours;
      if (stays)
        expect(item.tourStops.map((s: { id: number }) => s.id)).toEqual(stops);
      else expect(Object.keys(item)).toEqual(["id"]);
    }
  );

  it.each(LITERAL)(
    "tours { tours { tourStopCount %s } }",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      await tourWithStops(2);

      const res = await api.gql(
        `query { tours { tours { id tourStopCount ${directive} } } }`,
        {},
        as
      );
      const resData =
        expectData<
          ListData<
            "tours",
            { tourStops: { id: number }[]; tourStopCount: number }
          >
        >(res);

      expect(res.errors).toBeUndefined();
      const [item] = resData.tours.tours;
      if (stays) expect(item.tourStopCount).toBe(2);
      else expect(Object.keys(item)).toEqual(["id"]);
    }
  );
});

describe("totalCount with a literal condition", () => {
  it.each(LITERAL)(
    "tours { totalCount %s tours { id } }",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      const { tour } = await tourWithStops(1);

      const res = await api.gql(
        `query { tours { totalCount ${directive} tours { id } } }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tours: stays
          ? { totalCount: 1, tours: [{ id: tour.id }] }
          : { tours: [{ id: tour.id }] },
      });
    }
  );

  it.each(LITERAL)(
    "tours { totalCount %s } alone",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      await tourWithStops(1);

      const res = await api.gql(
        `query { tours { totalCount ${directive} } }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({ tours: stays ? { totalCount: 1 } : {} });
    }
  );

  it.each(LITERAL)(
    "tours { totalCount tours %s { id } }: the list with the directive",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      const { tour } = await tourWithStops(1);

      const res = await api.gql(
        `query { tours { totalCount tours ${directive} { id } } }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tours: stays
          ? { totalCount: 1, tours: [{ id: tour.id }] }
          : { totalCount: 1 },
      });
    }
  );
});

describe("a variable that is sent", () => {
  it.each(WITH_VARIABLE)(
    "tour(id) { heroImage %s { id } } with $flag sent: %s -> %s",
    async (directive, value, stays) => {
      const { api, as } = await asEditor();
      const { tour, heroImageId } = await tourWithStops(1);

      const res = await api.gql(
        `query ($id: Int!, $flag: Boolean!) { tour(id: $id) { heroImage ${directive} { id } } }`,
        { id: tour.id, flag: value },
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tour: stays ? { heroImage: { id: heroImageId } } : {},
      });
    }
  );

  it.each(WITH_VARIABLE)(
    "tours { totalCount %s } with $flag sent: %s -> %s",
    async (directive, value, stays) => {
      const { api, as } = await asEditor();
      await tourWithStops(1);

      const res = await api.gql(
        `query ($flag: Boolean!) { tours { totalCount ${directive} } }`,
        { flag: value },
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({ tours: stays ? { totalCount: 1 } : {} });
    }
  );

  it.each(WITH_VARIABLE)(
    "tours { tours { tourStops %s { id } } } with $flag sent: %s -> %s",
    async (directive, value, stays) => {
      const { api, as } = await asEditor();
      const { stops } = await tourWithStops(2);

      const res = await api.gql(
        `query ($flag: Boolean!) { tours { tours { id tourStops ${directive} { id } } } }`,
        { flag: value },
        as
      );
      const resData =
        expectData<
          ListData<
            "tours",
            { tourStops: { id: number }[]; tourStopCount: number }
          >
        >(res);

      expect(res.errors).toBeUndefined();
      const [item] = resData.tours.tours;
      if (stays)
        expect(item.tourStops.map((s: { id: number }) => s.id)).toEqual(stops);
      else expect(Object.keys(item)).toEqual(["id"]);
    }
  );
});

describe("a variable that is declared with a default and not sent", () => {
  it.each(WITH_DEFAULT)(
    "tour(id) { heroImage %s { id } } with the default %s -> %s",
    async (directive, value, stays) => {
      const { api, as } = await asEditor();
      const { tour, heroImageId } = await tourWithStops(1);

      const res = await api.gql(
        `query ($id: Int!, $flag: Boolean = ${value}) { tour(id: $id) { heroImage ${directive} { id } } }`,
        { id: tour.id },
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tour: stays ? { heroImage: { id: heroImageId } } : {},
      });
    }
  );

  it.each(WITH_DEFAULT)(
    "tours { totalCount %s } with the default %s -> %s",
    async (directive, value, stays) => {
      const { api, as } = await asEditor();
      await tourWithStops(1);

      const res = await api.gql(
        `query ($flag: Boolean = ${value}) { tours { totalCount ${directive} } }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({ tours: stays ? { totalCount: 1 } : {} });
    }
  );
});

describe("a variable that is declared without a default and not sent", () => {
  it("a required variable that is not sent is refused, and nothing is answered", async () => {
    const { api, as } = await asEditor();
    const { tour } = await tourWithStops(1);

    const res = await api.gql(
      "query ($id: Int!, $flag: Boolean!) { tour(id: $id) { heroImage @include(if: $flag) { id } } }",
      { id: tour.id },
      as
    );

    expect(res.errors).toHaveLength(1);
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(res.data ?? null).toBeNull();
  });

  it.each(["@include(if: $flag)", "@skip(if: $flag)"])(
    "a nullable variable without a default used in %s is refused by validation",
    async (directive) => {
      const { api, as } = await asEditor();
      const { tour } = await tourWithStops(1);

      const res = await api.gql(
        `query ($id: Int!, $flag: Boolean) { tour(id: $id) { heroImage ${directive} { id } } }`,
        { id: tour.id },
        as
      );

      expect(res.errors).toHaveLength(1);
      expect(res.errors?.[0]?.extensions?.code).toBe(
        "GRAPHQL_VALIDATION_FAILED"
      );
      expect(res.data ?? null).toBeNull();
    }
  );
});

describe("a directive on a fragment spread and on an inline fragment", () => {
  it.each(LITERAL)("a named fragment spread %s", async (directive, stays) => {
    const { api, as } = await asEditor();
    const { tour, heroImageId } = await tourWithStops(1);

    const res = await api.gql(
      `query ($id: Int!) { tour(id: $id) { ...F ${directive} } }
       fragment F on Tour { heroImage { id } }`,
      { id: tour.id },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      tour: stays ? { heroImage: { id: heroImageId } } : {},
    });
  });

  it.each(LITERAL)(
    "an inline fragment on Tour %s",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      const { tour, heroImageId } = await tourWithStops(1);

      const res = await api.gql(
        `query ($id: Int!) { tour(id: $id) { ... on Tour ${directive} { heroImage { id } } } }`,
        { id: tour.id },
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tour: stays ? { heroImage: { id: heroImageId } } : {},
      });
    }
  );

  it.each(LITERAL)(
    "an inline fragment without a type %s",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      const { tour, heroImageId } = await tourWithStops(1);

      const res = await api.gql(
        `query ($id: Int!) { tour(id: $id) { ... ${directive} { heroImage { id } } } }`,
        { id: tour.id },
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tour: stays ? { heroImage: { id: heroImageId } } : {},
      });
    }
  );

  it.each(WITH_VARIABLE)(
    "a fragment spread on the items of tours %s with $flag sent: %s -> %s",
    async (directive, value, stays) => {
      const { api, as } = await asEditor();
      const { stops } = await tourWithStops(2);

      const res = await api.gql(
        `query ($flag: Boolean!) { tours { tours { id ...F ${directive} } } }
       fragment F on Tour { tourStops { id } }`,
        { flag: value },
        as
      );
      const resData =
        expectData<
          ListData<
            "tours",
            { tourStops: { id: number }[]; tourStopCount: number }
          >
        >(res);

      expect(res.errors).toBeUndefined();
      const [item] = resData.tours.tours;
      if (stays)
        expect(item.tourStops.map((s: { id: number }) => s.id)).toEqual(stops);
      else expect(Object.keys(item)).toEqual(["id"]);
    }
  );

  it.each(LITERAL)(
    "a fragment on the result type %s holds totalCount",
    async (directive, stays) => {
      const { api, as } = await asEditor();
      const { tour } = await tourWithStops(1);

      const res = await api.gql(
        `query { tours { ...Count ${directive} tours { id } } }
       fragment Count on TourQueryResult { totalCount }`,
        {},
        as
      );

      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        tours: stays
          ? { totalCount: 1, tours: [{ id: tour.id }] }
          : { tours: [{ id: tour.id }] },
      });
    }
  );
});
