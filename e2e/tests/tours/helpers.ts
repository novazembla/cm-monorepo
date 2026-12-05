/**
 * Page helpers and seed scenarios for the Tours journeys (not a spec file).
 * Selectors: role + accessible name, then label, then visible text.
 *
 * Navigation rule (as in the Events and Locations journeys): after login the journeys navigate
 * inside the SPA. "After reload" = leave the screen and open it again; every Tours screen
 * re-queries the API.
 *
 * The SPA runs with English as default language: the Tours schemas require the English intro and
 * description, and, once a hero image is set, its English alt text and credits.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import {
  PublishStatus,
  TOUR_PATH,
  type Factories,
} from "../../../packages/api/test/support/factories";
import { seededAt, sidebarLink, totalCount } from "../locations/helpers";

export {
  chooseInSelect,
  enterSpaUrl,
  savedToast,
  seededAt,
  sidebarLink,
  totalCount,
} from "../locations/helpers";

export const textbox = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
export const titleDe = (page: Page) => textbox(page, "Title (de)");
export const updateButton = (page: Page) =>
  page.getByRole("button", { name: "Update", exact: true });
export const saveButton = (page: Page) =>
  page.getByRole("button", { name: "Save", exact: true });

/** Data rows of the Tours list (every data row has an "Edit tour" action). */
export const tourRows = (page: Page) =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: "Edit tour" }) });
/** A list row by its Id (the first column; the row's accessible name starts with it). */
export const tourRowById = (page: Page, id: number) =>
  tourRows(page).and(page.getByRole("row", { name: new RegExp(`^${id} `) }));

/** Columns of the Tours list: Id, Title, status, Order number, Tour Stops, Author/Hero, Actions. */
export const STOP_COUNT_COLUMN = 4;
export const stopCountCell = (row: Locator) =>
  row.getByRole("cell").nth(STOP_COUNT_COLUMN);

export async function openToursList(page: Page, expectedTotal?: number) {
  await sidebarLink(page, "Tours").click();
  await expect(page).toHaveURL(/\/tours$/);
  if (expectedTotal !== undefined)
    await expect(totalCount(page, expectedTotal)).toBeVisible();
  else await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
}

/** Tours list → row (by Id cell) → "Edit tour"; waits for the update form. */
export async function openTourFromList(page: Page, title: string, id: number) {
  await tourRowById(page, id).getByRole("link", { name: "Edit tour" }).click();
  await expect(page).toHaveURL(new RegExp(`/tours/update/${id}/?$`));
  await expect(titleDe(page)).toHaveValue(title);
}

/** Sidebar → Tours → row → update form. */
export async function openTourForEdit(page: Page, title: string, id: number) {
  await openToursList(page);
  await openTourFromList(page, title, id);
}

/** The stop rows of the Update screen's listing (each has an "Update tour stop" action). */
export const stopRows = (page: Page) =>
  page
    .locator("[data-rfd-draggable-id]")
    .filter({ has: page.getByRole("button", { name: "Update tour stop" }) });
export const stopRow = (page: Page, title: string) =>
  stopRows(page).filter({ hasText: title });

/** Texts of the listing rows in screen order, as "<shown number> <title>". */
export async function listedStops(page: Page): Promise<string[]> {
  return (await stopRows(page).allInnerTexts()).map((t) =>
    t.replace(/\s+/g, " ").trim()
  );
}

/** The path editor's map container (Leaflet builds into it; the style request is blocked). */
export const mapContainer = (page: Page) =>
  page.locator(".mapcontainer.leaflet-container");
/** Drawn path(s) of the path editor. */
export const drawnPaths = (page: Page) =>
  page.locator(".mapcontainer .leaflet-overlay-pane path");
/** The stop markers the path editor puts on the map; each shows the stop's number. */
export const stopMarkers = (page: Page) =>
  page.locator(".mapcontainer .number-icon");
/** The length box below the map: "~<km>km / <mi>mi". */
export const lengthBox = (page: Page) =>
  page.getByText(/^~\d+\.\d\dkm \/ \d+\.\d\dmi$/);
export async function shownKm(page: Page): Promise<number> {
  // biome-ignore lint/performance/useDomNodeTextContent: Playwright locator.innerText(), not the DOM property
  const text = (await lengthBox(page).innerText()).trim();
  return Number(text.match(/^~(\d+\.\d\d)km/)?.[1] ?? NaN);
}

/** Move a stop one place down with the keyboard (@hello-pangea/dnd): Space, ArrowDown, Space. */
export async function moveStopDownByKeyboard(page: Page, stopId: number) {
  // the library's own drag handle attribute (not a test id); the only handle of the row
  const handle = page.locator(
    `[data-rfd-drag-handle-draggable-id="stop-${stopId}"]`
  );
  const announcement = page.locator("[id^='rfd-announcement']");
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(announcement).toHaveText(/lifted/i);
  await page.keyboard.press("ArrowDown");
  await expect(announcement).toHaveText(/moved/i);
  await page.keyboard.press("Space");
  await expect(announcement).toHaveText(/dropped/i);
}

/** Type into a rich-text editor of the form (click, then type). */
export async function typeRichText(page: Page, name: string, text: string) {
  await textbox(page, name).click();
  await page.keyboard.type(text);
}

/** Fill the four rich-text fields the stop and tour create forms need (DE and EN). */
export async function fillIntroAndDescription(
  page: Page,
  o: { introDe: string; introEn: string; descDe: string; descEn: string }
) {
  await typeRichText(page, "Intro (DE)", o.introDe);
  await typeRichText(page, "Intro (EN)", o.introEn);
  await typeRichText(page, "Description (DE)", o.descDe);
  await typeRichText(page, "Description (EN)", o.descEn);
}

/** Stop form: search the location by text and choose the option. */
export async function chooseLocation(
  page: Page,
  search: string,
  option: string
) {
  await page
    .getByRole("combobox", { name: "Location", exact: true })
    .fill(search);
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Clear selected element" })
  ).toBeVisible();
}

/**
 * A tour as the admin app keeps it, ready to be saved from the Update form: German and English
 * texts, duration and distance, hero image with alt text and credits in both languages (the
 * form requires them once an image is set), `path` = the given one (default the drawn
 * FeatureCollection), `stops` stops "Halt n" at published locations "Tourort n" inside the
 * map bounds, owned by the tour's owner and numbered 1..n.
 */
export async function editableTour(
  f: Factories,
  o: {
    title: string;
    slug: { de: string; en: string };
    stops?: number;
    status?: number;
    ownerId?: number;
    orderNumber?: number;
    path?: Record<string, unknown>;
    hours?: number;
    locationOwnerId?: number;
  }
) {
  const locations: { id: number; title: string }[] = [];
  for (let n = 1; n <= (o.stops ?? 0); n++) {
    const title = `${o.title} Ort ${n}`;
    const { id } = await f.location({
      title,
      status: PublishStatus.PUBLISHED,
      ownerId: o.locationOwnerId,
      lat: 52.52 - (n - 1) * 0.005,
      lng: 13.405 + (n - 1) * 0.005,
      address: {
        street1: "Unter den Linden",
        houseNumber: String(n),
        postCode: "10117",
        city: "Berlin",
      },
    });
    locations.push({ id, title });
  }
  const tour = await f.tour({
    title: o.title,
    slug: o.slug,
    status: o.status ?? PublishStatus.DRAFT,
    ownerId: o.ownerId,
    orderNumber: o.orderNumber,
    path: o.path ?? TOUR_PATH,
    heroImage: {
      alt: { de: "Alt", en: "Alt" },
      credits: { de: "Foto", en: "Photo" },
    },
    teaser: { de: "<p>Anriss</p>", en: "<p>Teaser</p>" },
    description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
    duration: { de: "2 Stunden", en: "2 hours" },
    distance: { de: "3 km", en: "3 km" },
    updatedAt: o.hours !== undefined ? seededAt(o.hours) : undefined,
  });
  const stops: {
    id: number;
    number: number;
    title: string;
    locationId: number;
  }[] = [];
  for (const [k, loc] of locations.entries()) {
    const title = `Halt ${k + 1}`;
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      title,
      teaser: { de: "<p>Anriss</p>", en: "<p>Teaser</p>" },
      description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
      ownerFromTour: true,
      numberByCount: true,
    });
    stops.push({ id: stop.id, number: stop.number, title, locationId: loc.id });
  }
  return { tour: { ...tour, title: o.title }, locations, stops };
}
