/**
 * Gallery images on Locations Update (components/forms/FieldImages.tsx, utils/fieldImagesHelpers.ts) with the
 * REST upload stubbed (support/uploads.ts): Move up changes the saved order; an upload into a new slot adds the
 * new image to `images`.
 *
 * Already pinned elsewhere (not repeated): Move down, delete and an empty new slot by
 * `apps/backend/test/browser/locations/images.browser.test.tsx`.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { defaultLanguage } from "~/config/internationalization";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";
import { imageFile, stubUploads } from "../../support/uploads";
import {
  NO_MAP,
  PROCESSING,
  imageInput,
  imageStatusStillUploaded,
  reserveHeaderSpace,
  updateButton,
} from "./helpers";

// the language whose image texts are required (VITE_DEFAULT_LANGUAGE)
const REQ = defaultLanguage;

beforeEach(reserveHeaderSpace);

const renderUpdate = () => {
  // the fixture is PUBLISHED: a save fires the cache-warming fetches
  mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: {
      ...locationHandlers({ location: locationFixture() }),
      imageStatus: imageStatusStillUploaded,
    },
    config: NO_MAP,
  });
};

const gallery = () => page.getByRole("group", { name: "Images" });
const galleryText = (
  field: "Alternative text" | "Copyright information",
  i: number,
  lang = REQ
) =>
  gallery()
    .getByRole("textbox", { name: `${field} (${lang})` })
    .nth(i);
const lastImages = (r: ReturnType<typeof renderUpdate>) =>
  r.apollo.lastCall("locationUpdate")?.variables.data.images;

describe("Locations Update: gallery images", () => {
  it("Move up on the second image changes the saved order (AG-UP9)", async () => {
    const r = renderUpdate();
    await expect
      .element(galleryText("Alternative text", 0, "de"))
      .toHaveValue("Bild 302");

    await gallery().getByRole("button", { name: "Move up" }).nth(1).click();
    await expect
      .element(galleryText("Alternative text", 0, "de"))
      .toHaveValue("Bild 303");
    await updateButton().click();

    await expect
      .poll(() => lastImages(r)?.set)
      .toEqual([{ id: 303 }, { id: 302 }]);
    expect(
      lastImages(r)?.update.map(
        (u: { where: { id: number }; data: { orderNumber: number } }) => [
          u.where.id,
          u.data.orderNumber,
        ]
      )
    ).toEqual([
      [303, 0],
      [302, 1],
    ]);
  });

  it("an image uploaded into a new slot is connected to the location and its id is added to images (AG-UP9)", async () => {
    const up = stubUploads();
    const r = renderUpdate();
    await expect
      .element(galleryText("Alternative text", 1, "de"))
      .toHaveValue("Bild 303");

    await gallery().getByRole("button", { name: "Add Image" }).click();
    await userEvent.upload(imageInput(gallery()), imageFile());

    await expect.element(gallery().getByText(PROCESSING)).toBeVisible();
    expect(up.last()?.connectWith).toEqual({
      locations: { connect: { id: 21 } },
    });

    await userEvent.fill(galleryText("Alternative text", 2), "Neues Bild");
    await userEvent.fill(galleryText("Copyright information", 2), "Fotografin");
    await updateButton().click();

    await expect
      .poll(() => lastImages(r)?.set)
      .toEqual([{ id: 302 }, { id: 303 }, { id: 9001 }]);
    expect(lastImages(r)?.update[2]).toMatchObject({
      where: { id: 9001 },
      data: {
        orderNumber: 2,
        [`alt_${REQ}`]: "Neues Bild",
        [`credits_${REQ}`]: "Fotografin",
      },
    });
  });
});
