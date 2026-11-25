/**
 * Hero image on Locations Update (components/forms/FieldSingleImage.tsx, FieldImageUploader.tsx,
 * FieldImageCropPositionSelect.tsx) with the REST upload stubbed (support/uploads.ts): upload, error,
 * progress and cancel, refused files, delete, crop position, and the save that follows.
 *
 * Already pinned elsewhere (not repeated): the POST /image request shape and the processing state by
 * `apps/backend/test/browser/smoke/admin-uploads.browser.test.tsx`; alt text and credits required for a
 * stored hero image by `apps/backend/test/browser/locations/images.browser.test.tsx`.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Update as LocationUpdate } from "~/modules/Locations/Update";
import { defaultLanguage } from "~/config/internationalization";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers } from "../../support/apollo";
import {
  locationFixture,
  locationHandlers,
  locationImage,
  locationUpdateRoute,
} from "../../support/data";
import {
  IMAGE_MIN_BYTES,
  imageFile,
  makeFile,
  stubUploads,
} from "../../support/uploads";
import {
  BUG_ASSERT,
  DELETE_ERROR,
  IMAGE_DROP_TEXT,
  INVALID_TYPE,
  NO_MAP,
  PROCESSING,
  TOO_SMALL,
  UPLOAD_ERROR,
  imageInput,
  imageStatusStillUploaded,
  leaveGuardArmed,
  reserveHeaderSpace,
  updateButton,
} from "./helpers";

// the language whose image texts are required (VITE_DEFAULT_LANGUAGE)
const REQ = defaultLanguage;

beforeEach(reserveHeaderSpace);

const renderUpdate = (
  location: Record<string, unknown>,
  extra: GqlHandlers = {}
) => {
  // the fixture is PUBLISHED: a save fires the cache-warming fetches
  mockWindowFetch();
  return renderWithProviders(<LocationUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: {
      ...locationHandlers({ location }),
      imageDelete: { data: { imageDelete: { result: true } } },
      imageStatus: imageStatusStillUploaded,
      ...extra,
    },
    config: NO_MAP,
  });
};

const titleDe = () =>
  page.getByRole("textbox", { name: "Title (de)", exact: true });
const hero = () => page.getByRole("group", { name: "Featured image" });
const heroText = (
  field: "Alternative text" | "Copyright information",
  lang = REQ
) => hero().getByRole("textbox", { name: `${field} (${lang})` });
const lastSave = (r: ReturnType<typeof renderUpdate>) =>
  r.apollo.lastCall("locationUpdate")?.variables.data;

const deleteHeroImage = async () => {
  await hero().getByRole("button", { name: "Delete image" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
};

describe("Locations Update: hero image upload", () => {
  it("an uploaded image is connected to the location, shows the processing panel, makes alt text and credits required and is saved as heroImage.connect (AG-UP1)", async () => {
    const up = stubUploads();
    const r = renderUpdate(locationFixture({ heroImage: null }));
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await userEvent.upload(imageInput(hero()), imageFile());

    await expect.element(hero().getByText(PROCESSING)).toBeVisible();
    expect(up.requests).toHaveLength(1);
    expect(up.last()?.route).toBe("image");
    expect(up.last()?.connectWith).toEqual({
      heroImageLocations: { connect: { id: 21 } },
    });

    await updateButton().click();
    await expect
      .element(heroText("Alternative text"))
      .toHaveAccessibleDescription(/required/);
    await expect
      .element(heroText("Copyright information"))
      .toHaveAccessibleDescription(/required/);
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);

    await userEvent.fill(heroText("Alternative text"), "Neues Bild");
    await userEvent.fill(heroText("Copyright information"), "Fotografin");
    await updateButton().click();

    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
    expect(lastSave(r).heroImage).toMatchObject({
      connect: { id: 9001 },
      update: {
        cropPosition: 0,
        [`alt_${REQ}`]: "Neues Bild",
        [`credits_${REQ}`]: "Fotografin",
      },
    });
  });

  it("a rejected upload shows the error text, the save sends no heroImage and the leave guard is released (AG-UP2)", async () => {
    const up = stubUploads();
    up.respondWith("image", { status: 500 });
    const r = renderUpdate(locationFixture({ heroImage: null }));
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await userEvent.upload(imageInput(hero()), imageFile());

    await expect.element(hero().getByText(UPLOAD_ERROR)).toBeVisible();
    expect(up.last()?.state).toBe("failed");
    await expect.element(hero().getByText(PROCESSING)).not.toBeInTheDocument();
    await expect.poll(leaveGuardArmed).toBe(false);

    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
    expect(lastSave(r)).not.toHaveProperty("heroImage");
  });

  it("a running upload shows its progress and arms the leave guard; Cancel cancels the request without an error and releases the guard (AG-UP3)", async () => {
    const up = stubUploads();
    const h = up.hold();
    renderUpdate(locationFixture({ heroImage: null }));
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await userEvent.upload(imageInput(hero()), imageFile());
    (await h.reached).progress(50, 100);

    await expect.element(hero().getByText("50%")).toBeVisible();
    await expect.poll(leaveGuardArmed).toBe(true);

    await hero().getByRole("button", { name: "Cancel upload" }).click();

    await expect.poll(() => h.request?.state).toBe("cancelled");
    await expect.element(hero().getByText(IMAGE_DROP_TEXT)).toBeVisible();
    await expect
      .element(hero().getByText(UPLOAD_ERROR))
      .not.toBeInTheDocument();
    await expect.poll(leaveGuardArmed).toBe(false);
  });

  it("a file below the minimum size is refused with a message and sends no request (AG-UP4)", async () => {
    const up = stubUploads();
    renderUpdate(locationFixture({ heroImage: null }));
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await userEvent.upload(
      imageInput(hero()),
      imageFile({ size: IMAGE_MIN_BYTES - 1024 })
    );

    await expect.element(hero().getByText(TOO_SMALL)).toBeVisible();
    expect(up.requests).toHaveLength(0);
  });

  it("a text/plain file is refused with a message and sends no request (AG-UP4)", async () => {
    const up = stubUploads();
    renderUpdate(locationFixture({ heroImage: null }));
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await userEvent.upload(
      imageInput(hero()),
      makeFile({ name: "notes.txt", type: "text/plain", size: 120 * 1024 })
    );

    await expect.element(hero().getByText(INVALID_TYPE)).toBeVisible();
    expect(up.requests).toHaveLength(0);
  });
});

describe("Locations Update: hero image delete", () => {
  it("a failed image delete shows the deletion error and keeps the image (AG-UP5)", async () => {
    const r = renderUpdate(locationFixture(), {
      imageDelete: { errors: [{ message: "Delete failed" }] },
    });
    await expect
      .element(hero().getByRole("img", { name: "Featured image" }))
      .toBeVisible();

    await deleteHeroImage();

    await expect.element(hero().getByText(DELETE_ERROR)).toBeVisible();
    expect(r.apollo.lastCall("imageDelete")?.variables).toMatchObject({
      id: 301,
    });
    await expect
      .element(hero().getByRole("img", { name: "Featured image" }))
      .toBeVisible();
  });

  it("deleting the hero image sends imageDelete, empties alt text and credits, which are no longer required, and the save sends no heroImage.connect (AG-UP8)", async () => {
    const r = renderUpdate(locationFixture());
    await expect
      .element(heroText("Alternative text"))
      .toHaveValue(REQ === "de" ? "Bild 301" : "Image 301");

    await deleteHeroImage();

    await expect
      .poll(() => r.apollo.lastCall("imageDelete")?.variables)
      .toMatchObject({ id: 301 });
    await expect.element(hero().getByText(IMAGE_DROP_TEXT)).toBeVisible();
    for (const lang of ["de", "en"]) {
      await expect.element(heroText("Alternative text", lang)).toHaveValue("");
      await expect
        .element(heroText("Copyright information", lang))
        .toHaveValue("");
    }

    await updateButton().click();

    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
    expect(lastSave(r)?.heroImage?.connect).toBeUndefined();
    await expect
      .element(heroText("Alternative text"))
      .not.toHaveAccessibleDescription(/required/);
  });

  it("[BUG] KB-12001 an image uploaded after deleting the old one shows the processing panel, not the old picture (AG-UP6)", async () => {
    const up = stubUploads();
    renderUpdate(locationFixture());
    await expect
      .element(hero().getByRole("img", { name: "Featured image" }))
      .toBeVisible();

    await deleteHeroImage();
    await expect.element(hero().getByText(IMAGE_DROP_TEXT)).toBeVisible();
    await userEvent.upload(imageInput(hero()), imageFile());

    await expect.poll(() => up.last()?.state).toBe("succeeded");
    await expect
      .element(hero().getByText(IMAGE_DROP_TEXT))
      .not.toBeInTheDocument();
    await expect
      .element(hero().getByText(PROCESSING), BUG_ASSERT)
      .toBeVisible();
  });
});

describe("Locations Update: hero image crop position", () => {
  it("a stored crop position 1 shows Top and is saved as 1; choosing Left saves 4 (AG-UP7)", async () => {
    const r = renderUpdate(
      locationFixture({ heroImage: locationImage(301, { cropPosition: 1 }) })
    );
    await expect
      .poll(() => hero().getByRole("combobox").element().textContent)
      .toBe("Top");

    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
    expect(lastSave(r).heroImage).toMatchObject({
      connect: { id: 301 },
      update: { cropPosition: 1 },
    });

    // the crop position select is the only combobox in the hero image fieldset
    await hero().getByRole("combobox").click();
    await page.getByRole("option", { name: "Left", exact: true }).click();
    await expect
      .poll(() => hero().getByRole("combobox").element().textContent)
      .toBe("Left");
    await updateButton().click();

    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(2);
    expect(lastSave(r).heroImage).toMatchObject({
      connect: { id: 301 },
      update: { cropPosition: 4 },
    });
  });
});
