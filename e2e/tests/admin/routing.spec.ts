/**
 * Admin SPA routing as it behaves today (the router moves to a new major later; these journeys pin the behaviour through
 * URLs, roles, names and visible text only).
 *
 * URLs are literal on purpose: the spec never imports the app's route tables.
 * Where each URL is defined:
 * - /events/update/:id, /events, /locations, /pages, /users: apps/backend/src/modules/<Module>/moduleRoutes.ts
 * - /tours/:tourId/update/:tourStopId/ (trailing slash in the pattern): apps/backend/src/modules/Tours/moduleRoutes.ts
 * - /login, /homepage and the private module roots: apps/backend/src/config/routes.ts
 * - unknown paths: apps/backend/src/app/App.tsx (catch-all, NotFound page) and the module wrappers
 *   apps/backend/src/modules/<Module>/<Module>.tsx (catch-all, ModulePageNotFound)
 * - leave guard: apps/backend/src/components/forms/FormNavigationBlock.tsx
 *
 * A full page load right after the login can lose the session (refresh-token race), so the journeys that start with
 * `page.goto` of a private path log in with `loginWithSession`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs, loginWithSession } from "../../support/auth";
import { eventsList35, tourWithStops } from "../../support/scenarios";
import {
  eventRow,
  openEventsList,
  sidebarLink,
  totalCount,
} from "../events/helpers";

const titleDe = (page: Page) =>
  page.getByRole("textbox", { name: "Title (de)", exact: true });
/**
 * Log in and wait until the store has saved the logged-in user to localStorage (it saves with a delay). A full page load
 * before that moment finds no local session and ends on the post-login landing page instead of the requested path.
 */
async function loginForFullLoad(page: Page) {
  await loginWithSession(page, "editor");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(
            window.localStorage.getItem("redux_localstorage_simple") ?? "{}"
          ).user?.authenticated
      )
    )
    .toBe(true);
}

const notFoundHeading = (page: Page) =>
  page.getByRole("heading", { name: "Not found", exact: true });
const goHome = (page: Page) =>
  page.getByRole("link", { name: "Go back to home screen" });

test.describe("Admin routing @admin", () => {
  test("AD-R1 deep link to an event's update screen shows the form of that event", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    const list = await eventsList35(f, base);
    const event = list.byTitle("Listevent 12");
    await loginForFullLoad(page);

    await page.goto(`/events/update/${event.id}`);
    await expect(page).toHaveURL(new RegExp(`/events/update/${event.id}$`));
    await expect(titleDe(page)).toHaveValue("Listevent 12");
    expect(network.blocked).toEqual([]);
  });

  test("AD-R1 deep link to a tour stop's update screen shows the form of that stop", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    const t = await tourWithStops(f, { stops: 2 });
    const stop = t.stops[1];
    await loginForFullLoad(page);

    await page.goto(`/tours/${t.tour.id}/update/${stop.id}/`);
    await expect(page).toHaveURL(
      new RegExp(`/tours/${t.tour.id}/update/${stop.id}/?$`)
    );
    await expect(titleDe(page)).toHaveValue("Halt 2");
    expect(network.blocked).toEqual([]);
  });

  test("AD-R2 an unknown top-level path shows the full-page Not found screen with the way home", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginForFullLoad(page);

    await page.goto("/nonsense");
    await expect(page).toHaveURL(/\/nonsense$/);
    await expect(notFoundHeading(page)).toBeVisible();
    await expect(
      page.getByText("The requested URL could not be found.")
    ).toBeVisible();
    await expect(goHome(page)).toBeVisible();
    // blank layout: no Sidebar
    await expect(
      page.getByRole("link", { name: "Events", exact: true })
    ).toHaveCount(0);
    expect(network.blocked).toEqual([]);
  });

  test("AD-R2 an unknown path inside a module shows the module's Not found inside the app layout", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginForFullLoad(page);

    await page.goto("/events/nonsense");
    await expect(page).toHaveURL(/\/events\/nonsense$/);
    await expect(notFoundHeading(page)).toBeVisible();
    await expect(
      page.getByText("The requested URL could not be found.")
    ).toBeVisible();
    // module catch-all: inside the layout (Sidebar present), without the "home" button of the full-page screen
    await expect(sidebarLink(page, "Events")).toBeVisible();
    await expect(goHome(page)).toHaveCount(0);
    expect(network.blocked).toEqual([]);
  });

  test("AD-R3 logged out, a private path ends on /login", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await page.goto("/events");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("AD-R3 after the login the app lands on the events list, not on the page asked for", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await page.goto("/locations");
    await expect(page).toHaveURL(/\/login$/);

    // Pins today's landing: the path the user asked for before the redirect is not used after the login.
    await page.getByLabel("Email Address").fill("editor@test.local");
    await page.getByLabel("Your password").fill("pw-editor");
    await page.getByRole("button", { name: "Login" }).click();
    await expect(page).toHaveURL(/\/events$/);
    await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("AD-R4 a list path with and without a trailing slash shows the events list", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginForFullLoad(page);

    await page.goto("/events");
    await expect(totalCount(page, 35)).toBeVisible();
    await expect(page).toHaveURL(/\/events$/);

    await page.goto("/events/");
    await expect(totalCount(page, 35)).toBeVisible();
    // today the URL keeps its trailing slash
    await expect(page).toHaveURL(/\/events\/$/);
    expect(network.blocked).toEqual([]);
  });

  test("AD-R5 back from an update screen returns to the events list", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    const list = await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);

    const event = list.byTitle("Listevent 12");
    await eventRow(page, "Listevent 12")
      .getByRole("link", { name: "Edit event" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/events/update/${event.id}$`));
    await expect(titleDe(page)).toHaveValue("Listevent 12");

    await page.goBack();
    await expect(page).toHaveURL(/\/events$/);
    await expect(totalCount(page, 35)).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("AD-R6 on a nested events route the Events link is the current one in the Sidebar, other modules are not", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    const list = await eventsList35(f, base);
    await loginForFullLoad(page);

    await page.goto(`/events/update/${list.byTitle("Listevent 12").id}`);
    await expect(titleDe(page)).toHaveValue("Listevent 12");
    await expect(sidebarLink(page, "Events")).toHaveAttribute(
      "aria-current",
      "page"
    );
    await expect(sidebarLink(page, "Locations")).not.toHaveAttribute(
      "aria-current",
      "page"
    );
    await expect(sidebarLink(page, "Tours")).not.toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(network.blocked).toEqual([]);
  });

  test("AD-R7 leaving a dirty update form through the Sidebar asks first; dismissing keeps the screen and the text", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    const list = await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    const event = list.byTitle("Listevent 12");
    await eventRow(page, "Listevent 12")
      .getByRole("link", { name: "Edit event" })
      .click();
    await expect(titleDe(page)).toHaveValue("Listevent 12");
    await titleDe(page).fill("Listevent 12 geaendert");

    const leave = page.getByRole("alertdialog", { name: "Unsaved changes" });
    await sidebarLink(page, "Locations").click();
    await expect(leave).toContainText(
      "It looks like you've unsaved changes. Leave without saving?"
    );
    await leave.getByRole("button", { name: "Cancel" }).click();
    await expect(leave).toBeHidden();

    // the guard must still be armed after the first dismissal: a second click asks again
    await sidebarLink(page, "Locations").click();
    await expect(leave).toContainText(
      "It looks like you've unsaved changes. Leave without saving?"
    );
    await leave.getByRole("button", { name: "Cancel" }).click();
    await expect(leave).toBeHidden();

    await expect(page).toHaveURL(new RegExp(`/events/update/${event.id}$`));
    await expect(titleDe(page)).toHaveValue("Listevent 12 geaendert");
    expect(network.blocked).toEqual([]);
  });

  test("AD-R7 accepting the leave question navigates to the clicked module", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    await eventRow(page, "Listevent 12")
      .getByRole("link", { name: "Edit event" })
      .click();
    await expect(titleDe(page)).toHaveValue("Listevent 12");
    await titleDe(page).fill("Listevent 12 geaendert");

    await sidebarLink(page, "Locations").click();
    await page
      .getByRole("alertdialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Leave without saving" })
      .click();

    await expect(page).toHaveURL(/\/locations$/);
    await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("AD-R8 back on a dirty update form asks first; dismissing keeps the screen, the URL and the text", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    const list = await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    const event = list.byTitle("Listevent 12");
    await eventRow(page, "Listevent 12")
      .getByRole("link", { name: "Edit event" })
      .click();
    await expect(titleDe(page)).toHaveValue("Listevent 12");
    await titleDe(page).fill("Listevent 12 geaendert");

    // the question is the app's own dialog: the browser shows no dialog of its own
    let nativeDialogs = 0;
    page.on("dialog", (d) => {
      nativeDialogs += 1;
      void d.dismiss();
    });
    const leave = page.getByRole("alertdialog", { name: "Unsaved changes" });
    await page.goBack();
    await expect(leave).toContainText(
      "It looks like you've unsaved changes. Leave without saving?"
    );
    await leave.getByRole("button", { name: "Cancel" }).click();
    await expect(leave).toBeHidden();
    // it asked once: after Cancel the question does not come back
    await expect(page).toHaveURL(new RegExp(`/events/update/${event.id}$`));
    await expect(leave).toBeHidden();
    expect(nativeDialogs).toBe(0);

    await expect(page).toHaveURL(new RegExp(`/events/update/${event.id}$`));
    await expect(titleDe(page)).toHaveValue("Listevent 12 geaendert");
    expect(network.blocked).toEqual([]);
  });

  test("AD-R8 accepting the leave question on back lands on the list", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    await eventRow(page, "Listevent 12")
      .getByRole("link", { name: "Edit event" })
      .click();
    await expect(titleDe(page)).toHaveValue("Listevent 12");
    await titleDe(page).fill("Listevent 12 geaendert");

    await page.goBack();
    await page
      .getByRole("alertdialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Leave without saving" })
      .click();

    await expect(page).toHaveURL(/\/events$/);
    await expect(totalCount(page, 35)).toBeVisible();
    expect(network.blocked).toEqual([]);
  });
});
