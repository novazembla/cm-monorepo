/**
 * Every list answers in a fixed order: rows equal in the requested order come by id, ascending, so
 * paging neither repeats nor skips a row. The rows below are equal in every sort value, and the heap
 * is reversed (each row is rewritten from the highest id to the lowest), so a sequential scan reads
 * them in descending id order and the database has no accidental help.
 */
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, sql, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import * as locationExport from "../location-export/helpers";
import * as eventExport from "../xlsx-export/helpers";

const SAME = "Same";
type DateUpdater = {
  update: (args: {
    where: { id: number };
    data: { updatedAt: Date };
  }) => Promise<unknown>;
};

const T = new Date("2030-01-01T12:00:00Z");
const ROWS = 6;
const PAGE = 3;

type Model = "event" | "location" | "tour" | "page";

const QUERY: Record<Model, { field: string; list: string }> = {
  event: { field: "events", list: "events" },
  location: { field: "locations", list: "locations" },
  tour: { field: "tours", list: "tours" },
  page: { field: "pages", list: "pages" },
};

const gql = (m: Model) => /* GraphQL */ `
  query ($orderBy: JSON, $pageIndex: Int, $pageSize: Int, $where: JSON) {
    ${QUERY[m].field}(orderBy: $orderBy, pageIndex: $pageIndex, pageSize: $pageSize, where: $where) {
      ${QUERY[m].list} { id }
    }
  }
`;

async function createRows(model: Model, count: number): Promise<number[]> {
  const f = getFactories();
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const o = { title: SAME, status: PublishStatus.PUBLISHED, updatedAt: T };
    const row =
      model === "event"
        ? await f.event(o)
        : model === "location"
          ? await f.location(o)
          : model === "tour"
            ? await f.tour(o)
            : await f.page(o);
    ids.push(row.id);
  }
  ids.sort((a, b) => a - b);
  // rewrite from the highest id to the lowest: the heap now holds the rows in reverse id order
  for (const id of [...ids].reverse()) {
    await (testDb()[model] as unknown as DateUpdater).update({
      where: { id },
      data: { updatedAt: T },
    });
  }
  return ids;
}

async function listPages(
  model: Model,
  orderBy: unknown,
  count: number,
  pageSize: number
): Promise<number[]> {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  const out: number[] = [];
  for (let pageIndex = 0; pageIndex * pageSize < count; pageIndex++) {
    const res = await api.gql(
      gql(model),
      { where: { title_de: SAME }, orderBy, pageIndex, pageSize },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const data =
      expectData<Record<string, Record<string, { id: number }[]>>>(res);
    out.push(
      ...data[QUERY[model].field][QUERY[model].list].map(
        (r: { id: number }) => r.id
      )
    );
  }
  return out;
}

const ORDERS = [{ updatedAt: "desc" }, { status: "asc" }, { title_de: "asc" }];

describe.each(["event", "location", "tour", "page"] as const)(
  "list order of %s",
  (model) => {
    it.each(ORDERS)(
      "equal rows sorted by %j page in ascending id",
      async (order) => {
        const ids = await createRows(model, ROWS);
        const got = await listPages(model, order, ROWS, PAGE);
        expect(got).toEqual(ids);
      }
    );

    it("a list without orderBy answers by id, ascending", async () => {
      const ids = await createRows(model, ROWS);
      const got = await listPages(model, undefined, ROWS, PAGE);
      expect(got).toEqual(ids);
    });
  }
);

describe("events without dates come last", () => {
  const setup = async () => {
    const f = getFactories();
    const a = await f.event({ title: SAME, dates: [{ day: "2030-06-01" }] });
    const u1 = await f.event({ title: SAME, dates: [] });
    const u2 = await f.event({ title: SAME, dates: [] });
    const c = await f.event({ title: SAME, dates: [{ day: "2030-06-03" }] });
    return { a: a.id, u1: u1.id, u2: u2.id, c: c.id };
  };

  it.each(["firstEventDate", "lastEventDate"])(
    "sorted by %s, undated events come last in both directions",
    async (col) => {
      const { a, u1, u2, c } = await setup();
      const desc = await listPages("event", { [col]: "desc" }, 4, 10);
      expect(desc).toEqual([c, a, u1, u2]);
      const asc = await listPages("event", { [col]: "asc" }, 4, 10);
      expect(asc).toEqual([a, c, u1, u2]);
    }
  );

  it("an event export sorted by first date descending writes the undated event last", async () => {
    const f = getFactories();
    const a = await f.event({ title: SAME, dates: [{ day: "2030-06-01" }] });
    const u = await f.event({ title: SAME, dates: [] });
    const c = await f.event({ title: SAME, dates: [{ day: "2030-06-03" }] });
    eventExport.clearExportsDir();
    const id = await eventExport.createExport({
      as: "editor",
      meta: {
        pageIndex: 0,
        pageSize: 50,
        where: { title_de: SAME },
        orderBy: { firstEventDate: "desc" },
      },
    });
    expect(await eventExport.runExport(id)).toBeNull();
    const { sheet } = await eventExport.readExportSheet(id);
    expect(sheet.data.map((r) => Number(r[eventExport.COL.id - 1]))).toEqual([
      c.id,
      a.id,
      u.id,
    ]);
  });
});

describe("export files fill the lists inside a row in the order of the lists", () => {
  const exportEvent = async (eventId: number) => {
    eventExport.clearExportsDir();
    const id = await eventExport.createExport({
      as: "editor",
      meta: { pageIndex: 0, pageSize: 50, where: { id: eventId } },
    });
    expect(await eventExport.runExport(id)).toBeNull();
    const { sheet } = await eventExport.readExportSheet(id);
    expect(sheet.data).toHaveLength(1);
    return sheet.data[0];
  };

  it("an event with two venues whose rows are stored in reverse order names the venue with the lowest id", async () => {
    const f = getFactories();
    const a = await f.location();
    const b = await f.location();
    const ev = await f.event({ locationIds: [b.id, a.id] });
    await sql(`UPDATE "Location" SET id = id WHERE id = $1`, [b.id]);
    await sql(`UPDATE "Location" SET id = id WHERE id = $1`, [a.id]);

    const row = await exportEvent(ev.id);
    expect(Number(row[eventExport.COL.locationId - 1])).toBe(
      Math.min(a.id, b.id)
    );
  });

  it("an event's showings on one day are written by start time", async () => {
    const ev = await getFactories().event({
      dates: [
        { day: "2030-06-01", begin: "14:00", end: "15:00" },
        { day: "2030-06-01", begin: "09:00", end: "10:00" },
        { day: "2030-06-01", begin: "11:00", end: "12:00" },
      ],
    });
    const stored = await testDb().eventDate.findMany({
      where: { eventId: ev.id },
      orderBy: { begin: "asc" },
    });

    const row = await exportEvent(ev.id);
    expect(String(row[eventExport.COL.datesIso - 1]).split(",\n")).toEqual(
      stored.map((d) => `${d.begin.toISOString()} - ${d.end.toISOString()}`)
    );
  });

  it("the first event type of an event is its term with the lowest id", async () => {
    const terms = getBaseline().eventType.terms;
    const ev = await getFactories().event({
      termIds: terms.map((t) => t.id).reverse(),
    });
    const lowest = [...terms].sort((x, y) => x.id - y.id)[0];
    // each update changes an indexed column, so the index lists the terms in reverse id order too
    const scratch = await getFactories().taxonomy({
      name: "Scratch",
      terms: [],
    });
    for (const t of [...terms].sort((x, y) => y.id - x.id)) {
      await sql(`UPDATE "Term" SET "taxonomyId" = $2 WHERE id = $1`, [
        t.id,
        scratch.id,
      ]);
      await sql(`UPDATE "Term" SET "taxonomyId" = $2 WHERE id = $1`, [
        t.id,
        getBaseline().eventType.taxonomyId,
      ]);
    }

    const row = await exportEvent(ev.id);
    expect(String(row[eventExport.COL.eventType1 - 1])).toBe(lowest.name_en);
  });

  it("a location's first further image is the one with the lowest order number, then id", async () => {
    const loc = await getFactories().location({ images: 3 });
    const images = await testDb().image.findMany({
      where: { locations: { some: { id: loc.id } } },
      orderBy: { id: "asc" },
    });
    const orderNumbers = [1, 0, 1];
    for (const [i, image] of images.entries()) {
      await testDb().image.update({
        where: { id: image.id },
        data: { orderNumber: orderNumbers[i] },
      });
    }
    for (const image of [...images].reverse()) {
      await sql(`UPDATE "Image" SET id = id WHERE id = $1`, [image.id]);
    }
    const expected = (
      await testDb().image.findUniqueOrThrow({ where: { id: images[1].id } })
    ).meta as { originalFileUrl: string };

    await locationExport.locationTaxonomies();
    locationExport.clearExportsDir();
    const id = await locationExport.createLocationExport({
      as: "editor",
      meta: { pageIndex: 0, pageSize: 50, where: { id: loc.id } },
    });
    expect(await locationExport.runLocationExport(id)).toBeNull();
    const { sheet } = await locationExport.readExportSheet(id);
    expect(
      locationExport.text(sheet.data[0], locationExport.COL.furtherImage1)
    ).toBe(expected.originalFileUrl);
  });
});
