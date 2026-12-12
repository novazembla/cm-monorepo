/**
 * Events Update: the gallery below the featured image (components/forms/FieldImages.tsx,
 * utils/fieldImagesHelpers.ts, modules/Events/Update.tsx). The gallery works as the one of the locations:
 * the form starts from the images the event already has (fixture: gallery images 402, 403 and 404), the
 * REST upload is the stub of support/uploads.ts, and the form keeps the ids of what it saved.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EventsUpdate } from "~/modules/Events/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import { locationImage } from "../../support/data";
import { imageFile, stubUploads } from "../../support/uploads";
import { eventFixture, updateQueryResult, updateRoute } from "./fixtures";
import {
  PROCESSING,
  imageInput,
  imageStatusStillUploaded,
  reserveHeaderSpace,
} from "../uploads/helpers";

// the event form edits German only, so the gallery texts are German whatever the default language is
const REQ = "de";

const gallery = () => page.getByRole("group", { name: "Images" });
const galleryAlt = (i: number) =>
  gallery().getByRole("textbox", { name: "Alternative text (de)" }).nth(i);
const galleryText = (
  field: "Alternative text" | "Copyright information",
  i: number,
  lang = REQ
) =>
  gallery()
    .getByRole("textbox", { name: `${field} (${lang})` })
    .nth(i);
const rowCount = () =>
  gallery().getByRole("textbox", { name: "Alternative text (de)" }).all()
    .length;
const updateButton = () => page.getByRole("button", { name: "Update" });
const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });

const images = (...ids: number[]) => ids.map((id) => locationImage(id));

const renderUpdate = (event: Record<string, unknown>) => {
  // saving the published fixture fires 8 cache-warming fetches; keep them off the network
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  reserveHeaderSpace();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    config: { mapStyleUrl: "" },
    handlers: {
      event: updateQueryResult(event),
      eventUpdate: (v) => ({ data: { eventUpdate: { id: v.id } } }),
      imageDelete: { data: { imageDelete: { result: true } } },
      imageStatus: imageStatusStillUploaded,
    },
  });
};

const lastImages = (r: ReturnType<typeof renderUpdate>) =>
  r.apollo.lastCall("eventUpdate")?.variables.data.images;

/** The images of the last save; fails when there was none. */
const sentImages = (r: ReturnType<typeof renderUpdate>) =>
  present(lastImages(r), "the images of the last save");

type ImageUpdate = {
  where: { id: number };
  data: { orderNumber: number; alt_de: string };
};

describe("Events Update: gallery", () => {
  it("shows the gallery below the featured image, in the order of the event", async () => {
    renderUpdate(eventFixture({ images: images(402, 403, 404) }));
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await expect.element(galleryAlt(0)).toHaveValue("Bild 402");
    await expect.element(galleryAlt(1)).toHaveValue("Bild 403");
    await expect.element(galleryAlt(2)).toHaveValue("Bild 404");
    const hero = page.getByRole("group", { name: "Featured image" });
    const heroBox = present(
      hero.element(),
      "the featured image"
    ).getBoundingClientRect();
    const galleryBox = present(
      gallery().element(),
      "the gallery"
    ).getBoundingClientRect();
    expect(galleryBox.top).toBeGreaterThan(heroBox.bottom);
  });

  it("an event without images shows the empty gallery and sends no images", async () => {
    const r = renderUpdate(eventFixture());
    await expect.element(titleDe()).toHaveValue("Jazzabend");
    await expect
      .element(gallery().getByText(/No additional images added/))
      .toBeVisible();

    await updateButton().click();

    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
    expect(r.apollo.lastCall("eventUpdate")?.variables.data).not.toHaveProperty(
      "images"
    );
  });

  it("moving an image down changes the order sent in images", async () => {
    const r = renderUpdate(eventFixture({ images: images(402, 403) }));
    await expect.element(galleryAlt(0)).toHaveValue("Bild 402");

    await gallery().getByRole("button", { name: "Move down" }).first().click();
    await expect.element(galleryAlt(0)).toHaveValue("Bild 403");
    await updateButton().click();

    await expect
      .poll(() => lastImages(r)?.set)
      .toEqual([{ id: 403 }, { id: 402 }]);
    expect(
      sentImages(r).update.map((u: ImageUpdate) => [
        u.where.id,
        u.data.orderNumber,
        u.data.alt_de,
      ])
    ).toEqual([
      [403, 0, "Bild 403"],
      [402, 1, "Bild 402"],
    ]);
    // the images are set, never connected or disconnected one by one
    expect(Object.keys(sentImages(r)).sort()).toEqual(["set", "update"]);
  });

  it("changed texts are sent with their image", async () => {
    const r = renderUpdate(eventFixture({ images: images(402, 403) }));
    await expect.element(galleryAlt(1)).toHaveValue("Bild 403");

    await userEvent.fill(galleryText("Alternative text", 1), "Neuer Text");
    await userEvent.fill(
      galleryText("Copyright information", 1),
      "Neue Person"
    );
    await updateButton().click();

    await expect.poll(() => lastImages(r)?.update?.length).toBe(2);
    expect(sentImages(r).update[1]).toMatchObject({
      where: { id: 403 },
      data: {
        orderNumber: 1,
        [`alt_${REQ}`]: "Neuer Text",
        [`credits_${REQ}`]: "Neue Person",
      },
    });
  });

  it("removing an image deletes it after confirmation and leaves it out of images", async () => {
    const r = renderUpdate(eventFixture({ images: images(402, 403) }));
    await expect.element(galleryAlt(1)).toHaveValue("Bild 403");

    await gallery()
      .getByRole("button", { name: "Delete image" })
      .first()
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();
    await expect
      .poll(() => r.apollo.lastCall("imageDelete")?.variables)
      .toMatchObject({ id: 402 });
    await expect.poll(rowCount).toBe(1);

    await updateButton().click();
    await expect.poll(() => lastImages(r)?.set).toEqual([{ id: 403 }]);
  });

  it("an added gallery slot without an uploaded image blocks the save", async () => {
    const r = renderUpdate(eventFixture({ images: images(402) }));
    await expect.element(galleryAlt(0)).toHaveValue("Bild 402");

    await gallery().getByRole("button", { name: "Add Image" }).click();
    await expect.poll(rowCount).toBe(2);
    await updateButton().click();

    await expect
      .element(gallery().getByText("Please upload an image"))
      .toBeVisible();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });

  it("alt text and credits of a gallery image are required in German, the language of the event form", async () => {
    const r = renderUpdate(
      eventFixture({
        images: [
          locationImage(402, {
            alt: { de: "", en: "" },
            credits: { de: "", en: "" },
          }),
        ],
      })
    );
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await updateButton().click();

    await expect
      .element(galleryText("Alternative text", 0))
      .toHaveAccessibleDescription(/required/);
    await expect
      .element(galleryText("Copyright information", 0))
      .toHaveAccessibleDescription(/required/);
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });

  it("shows the German alt text and credits only", async () => {
    renderUpdate(eventFixture({ images: images(402, 403) }));
    await expect.element(galleryAlt(1)).toHaveValue("Bild 403");

    expect(
      gallery()
        .getByRole("textbox", { name: /\(en\)/ })
        .elements()
    ).toHaveLength(0);
    expect(
      gallery()
        .getByRole("textbox", { name: "Copyright information (de)" })
        .elements()
    ).toHaveLength(2);
  });

  it("a save sends the German texts of an image and no English ones, so the stored English texts stay", async () => {
    const r = renderUpdate(eventFixture({ images: images(402, 403) }));
    await expect.element(galleryAlt(1)).toHaveValue("Bild 403");

    await userEvent.fill(galleryText("Alternative text", 1), "Neuer Text");
    await updateButton().click();

    await expect.poll(() => lastImages(r)?.update?.length).toBe(2);
    for (const entry of sentImages(r).update) {
      expect(Object.keys(entry.data).sort()).toEqual([
        "alt_de",
        "credits_de",
        "orderNumber",
      ]);
    }
    expect(sentImages(r).update[1].data).toEqual({
      orderNumber: 1,
      alt_de: "Neuer Text",
      credits_de: "Fotograf 403",
    });
  });

  it("an image that another record also uses keeps its English texts: they are not sent, not even empty", async () => {
    const r = renderUpdate(
      eventFixture({
        images: [
          locationImage(402, {
            alt: { de: "Gemeinsam", en: "Shared" },
            credits: { de: "Foto", en: "Photo" },
          }),
        ],
      })
    );
    await expect.element(galleryAlt(0)).toHaveValue("Gemeinsam");

    await updateButton().click();

    await expect.poll(() => lastImages(r)?.update?.length).toBe(1);
    const data = sentImages(r).update[0].data as Record<string, unknown>;
    expect(data).not.toHaveProperty("alt_en");
    expect(data).not.toHaveProperty("credits_en");
  });
});

describe("Events Update: gallery upload", () => {
  it("an image uploaded into a new slot is connected to the event and its id is added to images", async () => {
    const up = stubUploads();
    const r = renderUpdate(eventFixture({ images: images(402, 403) }));
    await expect.element(galleryAlt(1)).toHaveValue("Bild 403");

    await gallery().getByRole("button", { name: "Add Image" }).click();
    await userEvent.upload(imageInput(gallery()), imageFile());

    await expect.element(gallery().getByText(PROCESSING)).toBeVisible();
    expect(up.last()?.route).toBe("image");
    expect(up.last()?.connectWith).toEqual({
      events: { connect: { id: 12 } },
    });

    await userEvent.fill(galleryText("Alternative text", 2), "Neues Bild");
    await userEvent.fill(galleryText("Copyright information", 2), "Fotografin");
    await updateButton().click();

    await expect
      .poll(() => lastImages(r)?.set)
      .toEqual([{ id: 402 }, { id: 403 }, { id: 9001 }]);
    expect(sentImages(r).update[2]).toMatchObject({
      where: { id: 9001 },
      data: {
        orderNumber: 2,
        [`alt_${REQ}`]: "Neues Bild",
        [`credits_${REQ}`]: "Fotografin",
      },
    });
  });

  it("a second save keeps the ids of the first: the uploaded image is not sent twice and the form is not refilled", async () => {
    stubUploads();
    const r = renderUpdate(eventFixture({ images: images(402) }));
    await expect.element(galleryAlt(0)).toHaveValue("Bild 402");

    await gallery().getByRole("button", { name: "Add Image" }).click();
    await userEvent.upload(imageInput(gallery()), imageFile());
    await expect.element(gallery().getByText(PROCESSING)).toBeVisible();
    await userEvent.fill(galleryText("Alternative text", 1), "Neues Bild");
    await userEvent.fill(galleryText("Copyright information", 1), "Fotografin");

    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
    await expect
      .poll(() => lastImages(r)?.set)
      .toEqual([{ id: 402 }, { id: 9001 }]);
    const first = sentImages(r);

    // the save answer holds no images: the form keeps what it has, and nothing the user typed is lost
    await expect.element(galleryAlt(0)).toHaveValue("Bild 402");
    await expect
      .element(galleryText("Alternative text", 1))
      .toHaveValue("Neues Bild");
    expect(rowCount()).toBe(2);

    await titleDe().fill("Jazzabend 2");
    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(2);
    const second = sentImages(r);

    expect(second).toEqual(first);
    expect(second.set).toEqual([{ id: 402 }, { id: 9001 }]);
    expect(second.update).toHaveLength(2);
  });
});

describe("Events Update: ten images", () => {
  const ten = () => images(...Array.from({ length: 10 }, (_, i) => 410 + i));

  it("at nine images a tenth can be added, and then the two add controls are disabled with a note", async () => {
    renderUpdate(eventFixture({ images: ten().slice(0, 9) }));
    await expect.poll(rowCount).toBe(9);
    await expect
      .element(gallery().getByRole("button", { name: "Add Image" }))
      .toBeEnabled();
    expect(gallery().getByText("At most 10 images").elements()).toHaveLength(0);

    await gallery().getByRole("button", { name: "Add Image" }).click();

    await expect.poll(rowCount).toBe(10);
    await expect
      .element(gallery().getByRole("button", { name: "Add Image" }))
      .toBeDisabled();
    await expect
      .element(gallery().getByText("At most 10 images"))
      .toBeVisible();
    for (const button of gallery()
      .getByRole("button", { name: "Add a new image below the current one" })
      .all())
      await expect.element(button).toBeDisabled();
  });

  it("with ten images the add controls are disabled, and removing one enables them again", async () => {
    renderUpdate(eventFixture({ images: ten() }));
    await expect.poll(rowCount).toBe(10);

    const addButton = gallery().getByRole("button", { name: "Add Image" });
    await expect.element(addButton).toBeDisabled();
    await expect
      .element(gallery().getByText("At most 10 images"))
      .toBeVisible();
    const below = gallery().getByRole("button", {
      name: "Add a new image below the current one",
    });
    expect(below.all()).toHaveLength(10);
    for (const button of below.all())
      await expect.element(button).toBeDisabled();
    // the other row controls stay usable
    await expect
      .element(gallery().getByRole("button", { name: "Delete image" }).first())
      .toBeEnabled();

    await gallery()
      .getByRole("button", { name: "Delete image" })
      .first()
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect.poll(rowCount).toBe(9);
    await expect.element(addButton).toBeEnabled();
    expect(gallery().getByText("At most 10 images").elements()).toHaveLength(0);
  });
});
