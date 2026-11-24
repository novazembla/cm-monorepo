/**
 * Image conversion batch (`dbConvertImages`, run once with real `sharp`): one broken image must
 * not hold up the others.
 *
 * Intended behaviour: each image is handled on its own. The good images of the batch reach
 * READY; the broken one leaves PROCESSING and is marked as failed (ERROR, or FAILEDRETRY when
 * it is to be retried).
 *
 * Alone in its file: today a failing image ends the run while the other conversions are still
 * going, and their late writes must not reach another test's rows.
 */
import { describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import { fixtureImages, uploadedImageRow } from "../../support/images";
import { runScript } from "../../support/scripts";

describe("conversion batch with a broken image", () => {
  it("[BUG] F4 one corrupt image in a batch: the other images reach READY, the corrupt one is marked failed instead of staying PROCESSING", async () => {
    const img = await fixtureImages();
    const good1 = await uploadedImageRow(img.jpeg);
    const broken = await uploadedImageRow(img.corrupt);
    const good2 = await uploadedImageRow(img.png);

    await runScript("dbConvertImages");

    const status = async (id: number) =>
      (await testDb().image.findUnique({ where: { id } }))?.status;
    expect([ImageStatus.ERROR, ImageStatus.FAILEDRETRY]).toContain(
      await status(broken.id)
    );
    expect({
      good1: await status(good1.id),
      good2: await status(good2.id),
    }).toEqual({ good1: ImageStatus.READY, good2: ImageStatus.READY });
  }, 60_000);
});
