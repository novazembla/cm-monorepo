/**
 * XLSX event export: the gallery columns. Ten columns "Further images (1)" … "(10)" ("Bilder (1)" …
 * "(10)" in German) follow the featured image, each with the URL of the original file of one gallery image,
 * in gallery order. A gallery holds at most ten images, so the eleventh image of a record that the
 * API did not check (data from before the limit) is not exported.
 * The code that writes them: the header row in `doChores` and `eventToArray` in
 * packages/api/src/scripts/processEventDataExportFile.ts.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import {
  COL,
  GALLERY_COLUMNS,
  clearExportsDir,
  createExport,
  readExportSheet,
  rowsById,
  runExport,
  text,
} from "./helpers";

async function exportRows(lang: "en" | "de" = "en") {
  const id = await createExport({ as: "editor", lang });
  const err = await runExport(id);
  if (err) throw new Error(`export run failed: ${err}`);
  const { sheet } = await readExportSheet(id);
  return { sheet, byId: rowsById(sheet) };
}

const urlsOf = async (ids: number[]) => {
  const rows = await testDb().image.findMany({ where: { id: { in: ids } } });
  const byId = new Map(
    rows.map((r) => [
      r.id,
      (r.meta as { originalFileUrl?: string }).originalFileUrl ?? "",
    ])
  );
  return ids.map((id) => byId.get(id));
};

const galleryCols = (row: unknown[] | undefined) =>
  Array.from({ length: GALLERY_COLUMNS }, (_, i) =>
    text(row, COL.furtherImage1 + i)
  );

describe("XLSX event export: gallery columns", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("the ten gallery columns follow the featured image, with their header in each language", async () => {
    await getFactories().event();

    const en = await exportRows("en");
    const de = await exportRows("de");

    expect(en.sheet.header).toHaveLength(COL.furtherImage1 - 1 + 10);
    expect(en.sheet.header[COL.featuredImage - 1]).toBe("Featured image");
    expect(
      en.sheet.header.slice(COL.furtherImage1 - 1, COL.furtherImage1 + 9)
    ).toEqual(
      Array.from({ length: 10 }, (_, i) => `Further images (${i + 1})`)
    );
    expect(de.sheet.header[COL.featuredImage - 1]).toBe("Poster Bild");
    expect(
      de.sheet.header.slice(COL.furtherImage1 - 1, COL.furtherImage1 + 9)
    ).toEqual(Array.from({ length: 10 }, (_, i) => `Bilder (${i + 1})`));
  });

  it("an event exports its gallery image URLs in gallery order, the unused columns stay empty", async () => {
    const f = getFactories();
    // the order numbers do not follow the ids
    const ev = await f.event({
      heroImage: true,
      images: [{ orderNumber: 2 }, { orderNumber: 0 }, { orderNumber: 1 }],
    });
    const without = await f.event();
    const [a, b, c] = ev.images.map((i) => i.id);

    const { byId } = await exportRows("en");

    expect(galleryCols(byId.get(ev.id))).toEqual([
      ...(await urlsOf([b, c, a])),
      ...Array(7).fill(""),
    ]);
    expect(galleryCols(byId.get(without.id))).toEqual(Array(10).fill(""));
    expect(text(byId.get(ev.id), COL.featuredImage)).toMatch(/^http/);
  });

  it("an event with eleven gallery images exports the first ten in order and not the eleventh", async () => {
    const f = getFactories();
    // factory data bypasses the limit of the API
    const ev = await f.event({
      images: Array.from({ length: 11 }, (_, i) => ({ orderNumber: 10 - i })),
    });
    // gallery order is the reverse of the ids
    const inOrder = ev.images.map((i) => i.id).reverse();

    const { byId, sheet } = await exportRows("en");

    const row = byId.get(ev.id);
    expect(galleryCols(row)).toEqual(await urlsOf(inOrder.slice(0, 10)));
    expect(galleryCols(row)).not.toContain((await urlsOf([inOrder[10]]))[0]);
    expect(sheet.data.every((r) => r.length <= COL.furtherImage1 + 9)).toBe(
      true
    );
  });
});
