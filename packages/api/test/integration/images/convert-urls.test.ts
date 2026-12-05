/**
 * Image conversion URLs (`dbConvertImages`, run once with real `sharp`): the URL of every
 * generated size is built like the original's URL, base URL + upload folder + file name.
 *
 * Uploads store `uploadFolder` with a leading slash (`routes/shared.ts › uploadFolderOf`),
 * so the row here uses that form rather than the fixture helper's default.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { fixtureImages, uploadedImageRow } from "../../support/images";
import { sandboxPath } from "../../support/sandbox";
import { runScript } from "../../support/scripts";

const convertWithFolder = async (uploadFolder: string) => {
  const img = await fixtureImages();
  const { id } = await uploadedImageRow(img.jpeg, { imageType: "normal" });
  const row = await testDb().image.findUniqueOrThrow({ where: { id } });
  await testDb().image.update({
    where: { id },
    data: { meta: { ...(row.meta as object), uploadFolder } },
  });
  await runScript("dbConvertImages");
  const converted = await testDb().image.findUniqueOrThrow({
    where: { id },
  });
  return Object.entries(
    (converted.meta as { availableSizes: Record<string, { url: string }> })
      .availableSizes
  )
    .filter(([key]) => key !== "original")
    .map(([, size]) => new URL(size.url).pathname);
};

describe("generated image URLs", () => {
  it("the URL of every generated size has a single slash between the base URL and the upload folder, like the original's URL", async () => {
    const img = await fixtureImages();
    const { id } = await uploadedImageRow(img.jpeg, { imageType: "normal" });
    const row = await testDb().image.findUniqueOrThrow({ where: { id } });
    await testDb().image.update({
      where: { id },
      data: {
        meta: { ...(row.meta as object), uploadFolder: "/img/fixtures" },
      },
    });

    await runScript("dbConvertImages");

    const converted = await testDb().image.findUniqueOrThrow({
      where: { id },
    });
    const paths = Object.entries(
      (converted.meta as { availableSizes: Record<string, { url: string }> })
        .availableSizes
    )
      .filter(([key]) => key !== "original")
      .map(([, size]) => new URL(size.url).pathname);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((p) => !p.startsWith("/img/fixtures/"))).toEqual([]);
  }, 60_000);

  it("an upload folder stored without a leading slash gives the same single-slash URLs", async () => {
    const paths = await convertWithFolder("img/fixtures");
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((p) => !p.startsWith("/img/fixtures/"))).toEqual([]);
  }, 60_000);

  it("the generated jpg and webp files exist on disk at the path the URL names", async () => {
    const paths = await convertWithFolder("/img/fixtures");
    expect(paths.some((p) => p.endsWith(".jpg"))).toBe(true);
    expect(paths.some((p) => p.endsWith(".webp"))).toBe(true);
    expect(paths.filter((p) => !existsSync(sandboxPath(`public${p}`)))).toEqual(
      []
    );
  }, 60_000);
});
