/**
 * List pagination above the maximum page size (500): `skip` and `take` must use the
 * same clamped page size, so page 1 of `pageSize: 501` starts right after the first 500 rows.
 */
import type { ListData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";

const ROWS = 501;

const rowsFor = (ownerId: number) =>
  Array.from({ length: ROWS }, (_, i) => ({
    ownerId,
    status: PublishStatus.PUBLISHED,
    title_de: `Row ${i + 1}`,
    title_en: `Row ${i + 1}`,
  }));

// The public event list answers current events only (last day not over in Berlin), so the event rows
// get a last date well in the future, and the expected ids are the current events of the database.
const IN_A_MONTH = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
const eventRowsFor = (ownerId: number) =>
  rowsFor(ownerId).map((row) => ({ ...row, lastEventDate: IN_A_MONTH }));
const currentEventIds = async () =>
  (
    await testDb().event.findMany({
      where: {
        status: PublishStatus.PUBLISHED,
        lastEventDate: { gte: new Date() },
      },
      orderBy: { id: "asc" },
      select: { id: true },
    })
  ).map((r) => r.id);

const ids = (items: { id: number }[] | null | undefined) =>
  (items ?? []).map((x) => x.id);

describe("list pagination above the maximum page size", () => {
  it("page 0 of pageSize 501 returns the first 500 events", async () => {
    const api = await startTestApi();
    await testDb().event.createMany({
      data: eventRowsFor(getBaseline().users.editor.id),
    });
    const all = await currentEventIds();
    expect(all.length).toBeGreaterThanOrEqual(501);

    const res = await api.gql<ListData<"events", { id: number }>>(
      'query { events(pageIndex: 0, pageSize: 501, orderBy: { id: "asc" }) { events { id } } }'
    );
    expect(res.errors).toBeUndefined();
    expect(ids(res.data?.events?.events)).toEqual(all.slice(0, 500));
  });

  it("page 1 of pageSize 501 returns the events after the first 500 (events)", async () => {
    const api = await startTestApi();
    await testDb().event.createMany({
      data: eventRowsFor(getBaseline().users.editor.id),
    });
    const all = await currentEventIds();
    expect(all.length).toBeGreaterThanOrEqual(501);

    const res = await api.gql<ListData<"events", { id: number }>>(
      'query { events(pageIndex: 1, pageSize: 501, orderBy: { id: "asc" }) { events { id } } }'
    );
    expect(res.errors).toBeUndefined();
    expect(ids(res.data?.events?.events)).toEqual(all.slice(500));
  });

  it("page 1 of pageSize 501 returns the locations after the first 500 (locations)", async () => {
    const api = await startTestApi();
    await testDb().location.createMany({
      data: rowsFor(getBaseline().users.editor.id),
    });
    const all = (
      await testDb().location.findMany({
        orderBy: { id: "asc" },
        select: { id: true },
      })
    ).map((r) => r.id);

    const res = await api.gql<ListData<"locations", { id: number }>>(
      'query { locations(pageIndex: 1, pageSize: 501, orderBy: { id: "asc" }) { locations { id } } }'
    );
    expect(res.errors).toBeUndefined();
    expect(ids(res.data?.locations?.locations)).toEqual(all.slice(500));
  });

  it("page 1 of pageSize 501 returns the pages after the first 500 (pages)", async () => {
    const api = await startTestApi();
    await testDb().page.createMany({
      data: rowsFor(getBaseline().users.editor.id),
    });
    const all = (
      await testDb().page.findMany({
        orderBy: { id: "asc" },
        select: { id: true },
      })
    ).map((r) => r.id);

    const res = await api.gql<ListData<"pages", { id: number }>>(
      'query { pages(pageIndex: 1, pageSize: 501, orderBy: { id: "asc" }) { pages { id } } }'
    );
    expect(res.errors).toBeUndefined();
    expect(ids(res.data?.pages?.pages)).toEqual(all.slice(500));
  });

  it("page 1 of pageSize 501 returns the tours after the first 500 (tours), and page 1 of pageSize 500 the same rows", async () => {
    const api = await startTestApi();
    const ownerId = getBaseline().users.editor.id;
    await testDb().tour.createMany({
      data: Array.from({ length: ROWS }, (_, i) => ({
        ownerId,
        status: PublishStatus.PUBLISHED,
        path: [],
        title_de: `Tour ${i + 1}`,
        title_en: `Tour ${i + 1}`,
      })),
    });
    const all = (
      await testDb().tour.findMany({
        orderBy: { id: "asc" },
        select: { id: true },
      })
    ).map((r) => r.id);

    const over = await api.gql<ListData<"tours", { id: number }>>(
      'query { tours(pageIndex: 1, pageSize: 501, orderBy: { id: "asc" }) { tours { id } } }'
    );
    const max = await api.gql<ListData<"tours", { id: number }>>(
      'query { tours(pageIndex: 1, pageSize: 500, orderBy: { id: "asc" }) { tours { id } } }'
    );
    expect(over.errors).toBeUndefined();
    expect(ids(over.data?.tours?.tours)).toEqual(all.slice(500));
    expect(ids(max.data?.tours?.tours)).toEqual(all.slice(500));
  });
});
