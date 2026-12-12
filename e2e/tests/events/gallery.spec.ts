/**
 * Event gallery journeys (@events): an editor edits the gallery of an event on the update screen. Editor, English UI.
 *
 * "Reopened" is checked by leaving the form and opening it again inside the SPA (see helpers.ts: a full page
 * load right after login loses the session in about 1 of 10 runs).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import { photoPng } from "../../support/upload-files";
import {
  ImageStatus,
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import { openEventForEdit, savedToast } from "./helpers";

/** The form requires a German description; the factory default is empty. */
const DESC = { de: "<p>Beschreibung</p>", en: "" };

const image = (n: number) => ({
  alt: { de: `Picture ${n}`, en: `Bild ${n}` },
  credits: { de: `Photo ${n}`, en: `Foto ${n}` },
});

const gallery = (page: import("@playwright/test").Page) =>
  page.getByRole("group", { name: "Images" });
const altTexts = (page: import("@playwright/test").Page) =>
  gallery(page).getByRole("textbox", { name: "Alternative text (de)" });
const update = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Update", exact: true });

/** The gallery of an event as stored: ids in the order the website shows them. */
const storedGallery = async (eventId: number) =>
  (
    await e2eDb().image.findMany({
      where: { events: { some: { id: eventId } } },
      orderBy: [{ orderNumber: "asc" }, { id: "asc" }],
      select: { id: true, alt_de: true, credits_de: true, status: true },
    })
  ).map((i) => ({ ...i }));

test.describe("Event gallery @events", () => {
  let f: Factories;

  test.beforeEach(async () => {
    ({ f } = await resetAndSeed());
  });

  test("an editor orders, captions, adds and removes gallery images of an event; each step is stored", async ({
    page,
  }) => {
    const ev = await f.event({
      title: "Galerie-Konzert",
      description: DESC,
      status: PublishStatus.PUBLISHED,
      dates: [{ day: "2030-05-01", begin: "10:00", end: "18:00" }],
      images: [image(1), image(2), image(3)],
    });
    const [first, second, third] = ev.images.map((i) => i.id);

    await loginAs(page, "editor");
    await openEventForEdit(page, "Galerie-Konzert", ev.id);
    await expect(altTexts(page)).toHaveCount(3);
    await expect(altTexts(page).nth(0)).toHaveValue("Picture 1");

    // order: the third image moves to the top; a caption changes
    await gallery(page).getByRole("button", { name: "Move up" }).nth(2).click();
    await gallery(page).getByRole("button", { name: "Move up" }).nth(1).click();
    await expect(altTexts(page).nth(0)).toHaveValue("Picture 3");
    await altTexts(page).nth(1).fill("First picture, new caption");
    await update(page).click();
    await expect(savedToast(page)).toBeVisible();

    await expect
      .poll(async () => (await storedGallery(ev.id)).map((i) => i.id))
      .toEqual([third, first, second]);
    expect((await storedGallery(ev.id)).map((i) => i.alt_de)).toEqual([
      "Picture 3",
      "First picture, new caption",
      "Picture 2",
    ]);

    // a new image goes into a new slot, with its texts
    await gallery(page).getByRole("button", { name: "Add Image" }).click();
    await gallery(page)
      .getByLabel(/^Image\s*\*?$/)
      .setInputFiles(photoPng());
    await expect(
      gallery(page).getByRole("button", { name: "Delete image" })
    ).toHaveCount(4);
    await altTexts(page).nth(3).fill("A new picture");
    await gallery(page)
      .getByRole("textbox", { name: "Copyright information (de)" })
      .nth(3)
      .fill("New Photographer");
    await update(page).click();
    // the upload links the image at once; the save then gives it its place and texts
    await expect
      .poll(async () => (await storedGallery(ev.id)).map((i) => i.alt_de))
      .toEqual([
        "Picture 3",
        "First picture, new caption",
        "Picture 2",
        "A new picture",
      ]);
    const added = (await storedGallery(ev.id))[3];
    expect(added.credits_de).toBe("New Photographer");

    // the next save sends the uploaded image once: still four images
    await altTexts(page).nth(3).fill("A new picture, edited");
    await update(page).click();
    await expect
      .poll(async () => (await storedGallery(ev.id)).map((i) => i.alt_de))
      .toEqual([
        "Picture 3",
        "First picture, new caption",
        "Picture 2",
        "A new picture, edited",
      ]);

    // removing an image deletes it after confirmation
    await gallery(page)
      .getByRole("button", { name: "Delete image" })
      .nth(1)
      .click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(altTexts(page)).toHaveCount(3);
    await update(page).click();
    await expect(savedToast(page)).toBeVisible();
    await expect
      .poll(async () => (await storedGallery(ev.id)).map((i) => i.id))
      .toEqual([third, second, added.id]);
    expect(
      (await e2eDb().image.findUnique({ where: { id: first } }))?.status
    ).toBe(ImageStatus.DELETED);

    // reopened: the gallery is the stored one
    await openEventForEdit(page, "Galerie-Konzert", ev.id);
    await expect(altTexts(page)).toHaveCount(3);
    await expect(altTexts(page).nth(0)).toHaveValue("Picture 3");
    await expect(altTexts(page).nth(2)).toHaveValue("A new picture, edited");
  });

  test("with ten images 'Add Image' and 'Add a new image below the current one' are disabled, with a note", async ({
    page,
  }) => {
    const ev = await f.event({
      title: "Zehn Bilder",
      description: DESC,
      status: PublishStatus.PUBLISHED,
      dates: [{ day: "2030-05-01", begin: "10:00", end: "18:00" }],
      images: Array.from({ length: 10 }, (_, i) => image(i + 1)),
    });

    await loginAs(page, "editor");
    await openEventForEdit(page, "Zehn Bilder", ev.id);

    await expect(altTexts(page)).toHaveCount(10);
    await expect(
      gallery(page).getByRole("button", { name: "Add Image" })
    ).toBeDisabled();
    await expect(gallery(page).getByText("At most 10 images")).toBeVisible();
    for (const button of await gallery(page)
      .getByRole("button", { name: "Add a new image below the current one" })
      .all())
      await expect(button).toBeDisabled();
  });
});
