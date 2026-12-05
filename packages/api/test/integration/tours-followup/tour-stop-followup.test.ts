/**
 * Tour stops, owner answers after the tours round:
 * - the database column of a stop's location is spelt `locationId`;
 * - the create input offers no `images` (the create ignores them; images are added on update);
 * - `tourStopRead` for an id that does not exist answers "Not found", like `tour`, `location`
 *   and `event`.
 */
import type { ToursData } from "../tours-api/types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { testDb } from "../../support/db";

describe("tour stop table", () => {
  it("the tour stop table's location column is named locationId", async () => {
    const rows = await testDb().$queryRawUnsafe<{ column_name: string }[]>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'TourStop'`
    );
    const columns = rows.map((r) => r.column_name);

    expect(columns).toContain("tourId");
    expect(columns).toContain("locationId");
    expect(columns).not.toContain("loactionId");
  });
});

describe("tour stop create input", () => {
  it("the tour stop create input has no images field", async () => {
    const api = await startTestApi();

    const res = await api.gql<{
      __type: { inputFields: { name: string }[] | null } | null;
    }>(
      `query ($name: String!) { __type(name: $name) { inputFields { name } } }`,
      {
        name: "TourStopCreateInput",
      }
    );

    expect(res.errors).toBeUndefined();
    const names = (
      (res.data?.__type?.inputFields ?? []) as { name: string }[]
    ).map((f) => f.name);
    expect(names).toContain("tourId");
    expect(names).not.toContain("images");
  });
});

describe("tourStopRead of a missing stop", () => {
  it("tourStopRead of an id that does not exist answers Not found", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      "query ($id: Int!) { tourStopRead(id: $id) { id } }",
      { id: 999999 },
      { as: editor }
    );

    expect(res.data?.tourStopRead ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe("Not found");
  });

  it("tourStopRead of an id that does not exist carries the code NOT_FOUND", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      "query ($id: Int!) { tourStopRead(id: $id) { id } }",
      { id: 999999 },
      { as: editor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("NOT_FOUND");
  });
});
