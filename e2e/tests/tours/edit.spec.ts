/**
 * e2e – Tours edit journeys (plan Appendix E: T-P3, T-P5, T-P11).
 * Editor, English UI, map style blocked (the path editor's Leaflet map is built anyway and draws
 * vector layers). "After reload" = leave the form and open it again inside the SPA.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import {
  chooseInSelect,
  drawnPaths,
  editableTour,
  lengthBox,
  mapContainer,
  openTourForEdit,
  savedToast,
  shownKm,
  sidebarLink,
  textbox,
  titleDe,
  updateButton,
} from "./helpers";

test.describe("Tours edit @tours", () => {
  let f: Factories;

  test.beforeEach(async ({ page }) => {
    ({ f } = await resetAndSeed());
    await loginAs(page, "editor");
  });

  test("edit title, intro, duration and distance, set Published, save: the values persist when the form is opened again (T-P3)", async ({
    page,
    network,
  }) => {
    const t = await editableTour(f, {
      title: "Altstadtrunde",
      slug: { de: "altstadtrunde", en: "old-town-walk" },
      stops: 2,
    });
    await openTourForEdit(page, "Altstadtrunde", t.tour.id);

    await titleDe(page).fill("Altstadtrunde Neu");
    await textbox(page, "Intro (DE)").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Neuer Anriss");
    await textbox(page, "Duration (de)").fill("90 Minuten");
    await textbox(page, "Duration (en)").fill("90 minutes");
    await textbox(page, "Distance (de)").fill("4,5 km");
    await textbox(page, "Distance (en)").fill("4.5 km");
    await chooseInSelect(page, "Publish status", "Published");
    await updateButton(page).click();
    await expect(savedToast(page)).toBeVisible();

    await openTourForEdit(page, "Altstadtrunde Neu", t.tour.id);
    await expect(
      page.getByRole("combobox", { name: "Publish status" })
    ).toHaveText("Published");
    await expect(textbox(page, "Intro (DE)")).toHaveText("Neuer Anriss");
    await expect(textbox(page, "Duration (de)")).toHaveValue("90 Minuten");
    await expect(textbox(page, "Duration (en)")).toHaveValue("90 minutes");
    await expect(textbox(page, "Distance (de)")).toHaveValue("4,5 km");
    await expect(textbox(page, "Distance (en)")).toHaveValue("4.5 km");

    const row = await e2eDb().tour.findUnique({ where: { id: t.tour.id } });
    expect(row).toMatchObject({
      title_de: "Altstadtrunde Neu",
      duration_de: "90 Minuten",
      duration_en: "90 minutes",
      distance_de: "4,5 km",
      distance_en: "4.5 km",
      status: PublishStatus.PUBLISHED,
    });
    expect(row?.teaser_de).toContain("Neuer Anriss");
    expect(row?.teaser_de).not.toContain(">Anriss<");
    // stops stay untouched by a tour save
    expect(await e2eDb().tourStop.count({ where: { tourId: t.tour.id } })).toBe(
      2
    );
    expect(network.blocked).toEqual([]);
  });

  test("draw a path in the path editor, save: the path is drawn again when the form is opened again (T-P5)", async ({
    page,
  }) => {
    const t = await editableTour(f, {
      title: "Tour ohne Weg",
      slug: { de: "tour-ohne-weg", en: "tour-without-path" },
      path: {},
    });
    await openTourForEdit(page, "Tour ohne Weg", t.tour.id);
    await expect(mapContainer(page)).toBeVisible();
    await expect(drawnPaths(page)).toHaveCount(0);
    await expect(lengthBox(page)).toHaveText("~0.00km / 0.00mi");

    // keep the drawing toolbar clear of the sticky sub navigation
    await mapContainer(page).evaluate((el) =>
      el.scrollIntoView({ block: "center" })
    );
    await page.getByTitle("Draw Polyline").click();
    const box = await mapContainer(page).boundingBox();
    if (!box) throw new Error("map container has no box");
    const points = [
      { x: Math.round(box.width * 0.3), y: Math.round(box.height * 0.3) },
      { x: Math.round(box.width * 0.5), y: Math.round(box.height * 0.5) },
      { x: Math.round(box.width * 0.7), y: Math.round(box.height * 0.4) },
    ];
    for (const position of points) await mapContainer(page).click({ position });
    // the polyline tool's "Finish" (the edit, drag and cut modes have hidden ones of their own)
    await page
      .locator(".leaflet-pm-actions-container .action-finish")
      .filter({ visible: true })
      .click();

    await expect(drawnPaths(page)).toHaveCount(1);
    await expect.poll(() => shownKm(page)).toBeGreaterThan(0);
    const drawnKm = await shownKm(page);
    await updateButton(page).click();
    await expect(savedToast(page)).toBeVisible();

    const row = await e2eDb().tour.findUnique({ where: { id: t.tour.id } });
    const path = row?.path as {
      type?: string;
      features: { geometry: { type: string; coordinates: unknown[] } }[];
    };
    expect(path?.type).toBe("FeatureCollection");
    expect(path?.features).toHaveLength(1);
    expect(path.features[0].geometry.type).toBe("LineString");
    expect(path.features[0].geometry.coordinates).toHaveLength(3);

    await openTourForEdit(page, "Tour ohne Weg", t.tour.id);
    await expect(drawnPaths(page)).toHaveCount(1);
    await expect.poll(() => shownKm(page)).toBe(drawnKm);
  });

  test("dirty tour form (typed title), click a sidebar link: confirm dialog; dismissing keeps the page (T-P11)", async ({
    page,
  }) => {
    const t = await editableTour(f, {
      title: "Ungespeicherte Tour",
      slug: { de: "ungespeicherte-tour", en: "unsaved-tour" },
    });
    await openTourForEdit(page, "Ungespeicherte Tour", t.tour.id);
    await titleDe(page).fill("Ungespeicherte Tour geändert");

    const dialogs: { type: string; message: string }[] = [];
    page.once("dialog", async (d) => {
      dialogs.push({ type: d.type(), message: d.message() });
      await d.dismiss();
    });
    await sidebarLink(page, "Events").click();

    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toEqual({
      type: "confirm",
      message: "It looks like you've unsaved changes. Leave without saving?",
    });
    await expect(page).toHaveURL(new RegExp(`/tours/update/${t.tour.id}/?$`));
    await expect(titleDe(page)).toHaveValue("Ungespeicherte Tour geändert");
  });
});
