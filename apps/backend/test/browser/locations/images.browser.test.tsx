/**
 * Locations Update: hero image and gallery images (components/forms/FieldSingleImage.tsx,
 * FieldImages.tsx, utils/fieldImagesHelpers.ts), rendered without the map.
 *
 * The upload itself (REST POST /image) is not driven: there is no helper for REST traffic in
 * browser tests. The tests start from images the location already has (fixture: hero image 301,
 * gallery images 302 and 303), which is the state after an upload.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  locationFixture,
  locationHandlers,
  locationImage,
  locationUpdateRoute,
} from "../../support/data";
import { defaultLanguage } from "~/config/internationalization";
import { NO_MAP } from "./helpers";

// the language whose image texts are required (VITE_DEFAULT_LANGUAGE; "en" in the browser project)
const REQ = defaultLanguage;
const OPT = defaultLanguage === "de" ? "en" : "de";

const renderUpdate = (location: Record<string, unknown>) => {
  // saving the published fixture fires 8 cache-warming fetches; keep them off the network
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: {
      ...locationHandlers({ location }),
      imageDelete: { data: { imageDelete: { result: true } } },
    },
    config: NO_MAP,
  });
};

const titleDe = () =>
  page.getByRole("textbox", { name: "Title (de)", exact: true });
const updateButton = () => page.getByRole("button", { name: "Update" });
const hero = () => page.getByRole("group", { name: "Featured image" });
const gallery = () => page.getByRole("group", { name: "Images" });
const galleryAlt = (i: number) =>
  gallery().getByRole("textbox", { name: "Alternative text (de)" }).nth(i);
const EMPTY = { de: "", en: "" };

describe("Locations Update: hero image", () => {
  it("with a hero image, alt text and credits in the default language are required (L-UI33)", async () => {
    const r = renderUpdate(
      locationFixture({
        heroImage: locationImage(301, {
          alt: EMPTY,
          credits: EMPTY,
          cropPosition: 0,
        }),
      })
    );
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect
      .element(hero().getByRole("img", { name: "Featured image" }))
      .toBeVisible();

    await updateButton().click();

    await expect
      .element(
        hero().getByRole("textbox", { name: `Alternative text (${REQ})` })
      )
      .toHaveAccessibleDescription(/required/);
    await expect
      .element(
        hero().getByRole("textbox", { name: `Copyright information (${REQ})` })
      )
      .toHaveAccessibleDescription(/required/);
    // the other language stays optional
    await expect
      .element(
        hero().getByRole("textbox", { name: `Alternative text (${OPT})` })
      )
      .not.toHaveAccessibleDescription(/required/);
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);

    await userEvent.fill(
      hero().getByRole("textbox", { name: `Alternative text (${REQ})` }),
      "Haus"
    );
    await userEvent.fill(
      hero().getByRole("textbox", { name: `Copyright information (${REQ})` }),
      "Fotograf"
    );
    await updateButton().click();
    await expect
      .poll(
        () =>
          r.apollo.lastCall("locationUpdate")?.variables.data.heroImage?.update
      )
      .toMatchObject({
        [`alt_${REQ}`]: "Haus",
        [`credits_${REQ}`]: "Fotograf",
      });
  });

  it("without a hero image, empty alt text and credits are accepted (L-UI33)", async () => {
    const r = renderUpdate(locationFixture({ heroImage: null }));
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect
      .element(
        hero().getByRole("textbox", { name: `Alternative text (${REQ})` })
      )
      .toHaveValue("");

    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
    await expect
      .element(
        hero().getByRole("textbox", { name: `Alternative text (${REQ})` })
      )
      .not.toHaveAccessibleDescription(/required/);
  });
});

describe("Locations Update: gallery images", () => {
  it("moving an image down changes the order sent in images (L-UI34)", async () => {
    const r = renderUpdate(locationFixture());
    await expect.element(galleryAlt(0)).toHaveValue("Bild 302");

    await gallery().getByRole("button", { name: "Move down" }).first().click();
    await expect.element(galleryAlt(0)).toHaveValue("Bild 303");
    await updateButton().click();

    await expect
      .poll(
        () => r.apollo.lastCall("locationUpdate")?.variables.data.images?.set
      )
      .toEqual([{ id: 303 }, { id: 302 }]);
    const update = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables.data.images.update;
    expect(
      update.map(
        (u: {
          where: { id: number };
          data: { orderNumber: number; alt_de: string };
        }) => [u.where.id, u.data.orderNumber, u.data.alt_de]
      )
    ).toEqual([
      [303, 0, "Bild 303"],
      [302, 1, "Bild 302"],
    ]);
  });

  it("removing an image deletes it after confirmation and leaves it out of images (L-UI34)", async () => {
    const r = renderUpdate(locationFixture());
    await expect.element(galleryAlt(1)).toHaveValue("Bild 303");

    await gallery()
      .getByRole("button", { name: "Delete image" })
      .first()
      .click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect
      .poll(() => r.apollo.lastCall("imageDelete")?.variables)
      .toMatchObject({ id: 302 });
    await expect
      .poll(
        () =>
          gallery()
            .getByRole("textbox", { name: "Alternative text (de)" })
            .all().length
      )
      .toBe(1);

    await updateButton().click();
    await expect
      .poll(
        () => r.apollo.lastCall("locationUpdate")?.variables.data.images?.set
      )
      .toEqual([{ id: 303 }]);
  });

  it("an added gallery slot without an uploaded image blocks the save (L-UI34)", async () => {
    const r = renderUpdate(locationFixture());
    await expect.element(galleryAlt(1)).toHaveValue("Bild 303");

    await gallery().getByRole("button", { name: "Add Image" }).click();
    await expect
      .poll(
        () =>
          gallery()
            .getByRole("textbox", { name: "Alternative text (de)" })
            .all().length
      )
      .toBe(3);
    await updateButton().click();

    await expect
      .element(gallery().getByText("Please upload an image"))
      .toBeVisible();
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);
  });
});
