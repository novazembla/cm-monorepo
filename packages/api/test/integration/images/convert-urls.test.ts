/**
 * Image conversion URLs (`dbConvertImages`, run once with real `sharp`): the URL of every
 * generated size is built like the original's URL, base URL + upload folder + file name.
 *
 * Uploads store `uploadFolder` with a leading slash (`routes/shared.ts › uploadFolderOf`),
 * so the row here uses that form rather than the fixture helper's default.
 */
import { describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { fixtureImages, uploadedImageRow } from "../../support/images";
import { runScript } from "../../support/scripts";

describe("generated image URLs", () => {
  it("[BUG] KB-21720 the URL of every generated size has a single slash between the base URL and the upload folder, like the original's URL", async () => {
    const img = await fixtureImages();
    const { id } = await uploadedImageRow(img.jpeg, { imageType: "normal" });
    const row: any = await testDb().image.findUniqueOrThrow({ where: { id } });
    await testDb().image.update({
      where: { id },
      data: { meta: { ...row.meta, uploadFolder: "/img/fixtures" } },
    });

    await runScript("dbConvertImages");

    const converted: any = await testDb().image.findUniqueOrThrow({
      where: { id },
    });
    const paths = Object.entries(
      converted.meta.availableSizes as Record<string, { url: string }>
    )
      .filter(([key]) => key !== "original")
      .map(([, size]) => new URL(size.url).pathname);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((p) => !p.startsWith("/img/fixtures/"))).toEqual([]);
  }, 60_000);
});
