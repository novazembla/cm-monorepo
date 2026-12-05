/**
 * Image conversion sizes (`dbConvertImages`, run once with real `sharp`): no derivative is
 * larger than the original in either dimension.
 *
 * "square" sizes are cropped (`fit: cover`), so a size whose box is larger than the original in
 * one dimension enlarges the image; "normal" sizes are fitted inside their box and never are.
 */
import { describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import { fixtureImages, uploadedImageRow } from "../../support/images";
import { runScript } from "../../support/scripts";

/** width × height of every generated size (the original itself excluded). */
async function derivedSizes(id: number) {
  const row = await testDb().image.findUniqueOrThrow({ where: { id } });
  expect(row.status).toBe(ImageStatus.READY);
  return Object.entries(
    (
      row.meta as {
        availableSizes: Record<string, { width: number; height: number }>;
      }
    ).availableSizes
  )
    .filter(([key]) => key !== "original")
    .map(([key, s]) => ({ key, width: s.width, height: s.height }));
}

describe("generated image sizes", () => {
  it("a 3000×200 square (profile) image gets no size that is higher than 200 px or wider than 3000 px", async () => {
    const img = await fixtureImages();
    const { id } = await uploadedImageRow(img.wide, { imageType: "square" });

    await runScript("dbConvertImages");

    const upscaled = (await derivedSizes(id)).filter(
      (s) => s.width > 3000 || s.height > 200
    );
    expect(upscaled).toEqual([]);
  }, 60_000);

  it("normal images (3000×200 and 800×600) get no size that is wider or higher than the original", async () => {
    const img = await fixtureImages();
    const wide = await uploadedImageRow(img.wide, { imageType: "normal" });
    const photo = await uploadedImageRow(img.jpeg, { imageType: "normal" });

    await runScript("dbConvertImages");

    expect(
      (await derivedSizes(wide.id)).filter(
        (s) => s.width > 3000 || s.height > 200
      )
    ).toEqual([]);
    expect(
      (await derivedSizes(photo.id)).filter(
        (s) => s.width > 800 || s.height > 600
      )
    ).toEqual([]);
  }, 60_000);
});
