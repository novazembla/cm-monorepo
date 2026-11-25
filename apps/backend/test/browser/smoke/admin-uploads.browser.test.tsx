/**
 * Round `admin` WP0b smoke: the upload stub (support/uploads.ts) on the real uploaders.
 * - An image dropped on the Locations Update hero image slot is POSTed to `/image` with the file,
 *   `ownerId` and `connectWith`; the stub's answer puts the uploader into the "processing" state.
 * - A held upload reports progress, answers on release, and a click on "Cancel upload" rejects it
 *   the way axios does (no error text); an error answer shows the uploader's error text.
 * - A CSV dropped on an Events and a Locations import reaches the mapping table.
 * - The stub is restored after each test.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import axios from "axios";
import { DataImportStatus } from "@culturemap/core";
import { Update as LocationUpdate } from "~/modules/Locations/Update";
import { Update as EventImportUpdate } from "~/modules/Events/ImportUpdate";
import { Update as LocationImportUpdate } from "~/modules/Locations/ImportUpdate";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  importFixture,
  importHandlers,
  importUpdateRoute,
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";
import { csvInput } from "../uploads/helpers";
import {
  IMAGE_MIN_BYTES,
  csvFile,
  imageFile,
  importUploadResponse,
  stubUploads,
  type UploadRequest,
} from "../../support/uploads";

const NO_MAP = { mapStyleUrl: "" };
// en: "Image successful uploaded. We are processing it now"
const PROCESSING = /We are processing it now/;
const UPLOAD_ERROR =
  "Unfortunately, we could not finish you upload please try again later";
const MAPPING_TITLE = "CSV column(s) to database columns mapping";

const heroDropZone = () => page.getByLabelText(/^Image\s*\*?$/).first();

const renderLocationWithoutHeroImage = () => {
  mockWindowFetch();
  return renderWithProviders(<LocationUpdate />, {
    ...locationUpdateRoute(),
    handlers: locationHandlers({
      location: locationFixture({ heroImage: null }),
    }),
    config: NO_MAP,
  });
};

describe("admin smoke: image upload on Locations Update", () => {
  it("an accepted image is POSTed to /image with the file, ownerId and connectWith and shows the processing state", async () => {
    const up = stubUploads();
    renderLocationWithoutHeroImage();
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");

    await userEvent.upload(heroDropZone(), imageFile());

    await expect.element(page.getByText(PROCESSING)).toBeVisible();
    expect(up.requests).toHaveLength(1);
    const req = up.last() as UploadRequest;
    expect(req.route).toBe("image");
    expect(req.method).toBe("post");
    expect(req.url).toMatch(/\/image$/);
    expect(req.fields.image).toEqual({
      name: "photo.jpg",
      size: 120 * 1024,
      type: "image/jpeg",
    });
    expect(req.fields.ownerId).toBe("2");
    expect(req.connectWith).toEqual({
      heroImageLocations: { connect: { id: 21 } },
    });
    expect(req.state).toBe("succeeded");
    expect(120 * 1024).toBeGreaterThan(IMAGE_MIN_BYTES);
  });

  it("a held upload shows its progress, a release answers it and the processing state follows", async () => {
    const up = stubUploads();
    const h = up.hold();
    renderLocationWithoutHeroImage();
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");

    await userEvent.upload(heroDropZone(), imageFile());
    const req = await h.reached;
    req.progress(50, 100);

    await expect.element(page.getByText("50%")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Cancel upload" }))
      .toBeVisible();
    expect(h.settled).toBe(false);

    h.release();
    await expect.element(page.getByText(PROCESSING)).toBeVisible();
    expect(h.settled).toBe(true);
  });

  it("Cancel upload rejects the held request as a cancel: no error text, the drop zone is back", async () => {
    const up = stubUploads();
    const h = up.hold();
    renderLocationWithoutHeroImage();
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");

    await userEvent.upload(heroDropZone(), imageFile());
    (await h.reached).progress(10, 100);
    await page.getByRole("button", { name: "Cancel upload" }).click();

    await expect.poll(() => h.request?.state).toBe("cancelled");
    await expect
      .element(
        page
          .getByText("Drag & drop an image here, or click to select one")
          .first()
      )
      .toBeVisible();
    await expect.element(page.getByText(UPLOAD_ERROR)).not.toBeInTheDocument();
  });

  it("an error answer shows the uploader's error text", async () => {
    const up = stubUploads();
    up.respondWith("image", { status: 500 });
    renderLocationWithoutHeroImage();
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");

    await userEvent.upload(heroDropZone(), imageFile());

    await expect.element(page.getByText(UPLOAD_ERROR)).toBeVisible();
    expect(up.last()?.state).toBe("failed");
  });

  it("the stub of the previous tests is restored", () => {
    expect(vi.isMockFunction(axios.request)).toBe(false);
  });
});

describe("admin smoke: CSV upload on an import", () => {
  beforeEach(() => {
    window.scrollTo(0, 0);
    document.body.style.paddingTop = "80px";
    return () => {
      document.body.style.paddingTop = "";
    };
  });

  it.each([
    ["event", EventImportUpdate],
    ["location", LocationImportUpdate],
  ] as const)(
    "a CSV upload on a new %s import reaches the mapping table",
    async (type, Screen) => {
      const up = stubUploads({ import: { data: importUploadResponse(type) } });
      renderWithProviders(<Screen />, {
        ...importUpdateRoute(type),
        handlers: importHandlers({
          type,
          import: importFixture(type, DataImportStatus.CREATED),
        }),
      });
      await expect
        .element(page.getByRole("textbox", { name: "Title" }))
        .toHaveValue(type === "event" ? "Event import" : "Location import");
      await expect
        .element(page.getByText(MAPPING_TITLE))
        .not.toBeInTheDocument();

      await userEvent.upload(await csvInput(), csvFile());

      await expect.element(page.getByText(MAPPING_TITLE)).toBeVisible();
      await expect
        .element(page.getByRole("combobox", { name: "CSV 1" }))
        .toBeVisible();
      const req = up.last() as UploadRequest;
      expect(req.route).toBe("import");
      expect(req.fields.file).toMatchObject({
        name: "import.csv",
        type: "text/csv",
      });
      expect(req.connectWith).toEqual({ dataImports: { connect: { id: 7 } } });
    }
  );
});
