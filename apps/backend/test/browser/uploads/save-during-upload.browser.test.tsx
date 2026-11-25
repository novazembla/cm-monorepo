/**
 * The Update screens while a hero image upload is still running (owner rule: Update is disabled until the
 * upload has finished, failed or been cancelled). The upload is held with the stub's hold mode
 * (support/uploads.ts), so the screen is checked while the request is provably pending.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { ReactElement } from "react";
import { Update as LocationUpdate } from "~/modules/Locations/Update";
import { Update as EventUpdate } from "~/modules/Events/Update";
import { Update as TourUpdate } from "~/modules/Tours/Update";
import { UpdateTourStop as TourStopUpdate } from "~/modules/Tours/UpdateTourStop";
import { Update as PageUpdate } from "~/modules/Pages/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers } from "../../support/apollo";
import {
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
  pageFixture,
  pageHandlers,
  pageUpdateRoute,
  tourFixture,
  tourHandlers,
  tourStopFixture,
  tourStopUpdateRoute,
  tourUpdateRoute,
} from "../../support/data";
import { imageFile, stubUploads } from "../../support/uploads";
import {
  eventFixture,
  updateQueryResult,
  updateRoute as eventUpdateRoute,
} from "../events/fixtures";
import {
  BUG_ASSERT,
  NO_MAP,
  imageInput,
  imageStatusStillUploaded,
  leaveGuardArmed,
  reserveHeaderSpace,
  updateButton,
} from "./helpers";

beforeEach(reserveHeaderSpace);

type Screen = {
  ui: ReactElement;
  route: { route: string; path: string };
  handlers: GqlHandlers;
  config?: Record<string, unknown>;
};

const renderScreen = (s: Screen) => {
  // Tours: the path editor's map style request; all: no network
  mockWindowFetch();
  return renderWithProviders(s.ui, {
    ...s.route,
    user: "editor",
    handlers: { ...s.handlers, imageStatus: imageStatusStillUploaded },
    ...(s.config ? { config: s.config } : {}),
  });
};

/** Hold the hero image upload at 50 % and check the screen is in that state. */
const startHeldUpload = async () => {
  const up = stubUploads();
  const h = up.hold();
  await userEvent.upload(imageInput(), imageFile());
  (await h.reached).progress(50, 100);
  await expect.element(page.getByText("50%")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Cancel upload" }))
    .toBeVisible();
  await expect.poll(leaveGuardArmed).toBe(true);
  expect(h.settled).toBe(false);
  return h;
};

describe("Update screens while an upload runs", () => {
  it("[BUG] KB-12002 Locations Update disables Update while a hero image upload is running (AG-UP13)", async () => {
    renderScreen({
      ui: <LocationUpdate />,
      route: locationUpdateRoute(),
      handlers: locationHandlers({
        location: locationFixture({ heroImage: null }),
      }),
      config: NO_MAP,
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Haus am See");
    await expect.element(updateButton()).toBeEnabled();

    await startHeldUpload();

    await expect.element(updateButton(), BUG_ASSERT).toBeDisabled();
  });

  it("[BUG] KB-12003 Events Update disables Update while a hero image upload is running (AG-UP13)", async () => {
    renderScreen({
      ui: <EventUpdate />,
      route: eventUpdateRoute(),
      handlers: { event: updateQueryResult(eventFixture({ heroImage: null })) },
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Jazzabend");
    await expect.element(updateButton()).toBeEnabled();

    await startHeldUpload();

    await expect.element(updateButton(), BUG_ASSERT).toBeDisabled();
  });

  it("[BUG] KB-12004 Tours Update disables Update while a hero image upload is running (AG-UP13)", async () => {
    renderScreen({
      ui: <TourUpdate />,
      route: tourUpdateRoute(),
      handlers: tourHandlers({ tour: tourFixture({ heroImage: null }) }),
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Rundgang Mitte");
    await expect.element(updateButton()).toBeEnabled();

    await startHeldUpload();

    await expect.element(updateButton(), BUG_ASSERT).toBeDisabled();
  });

  it("[BUG] KB-12005 UpdateTourStop disables Update while a hero image upload is running (AG-UP13)", async () => {
    renderScreen({
      ui: <TourStopUpdate />,
      route: tourStopUpdateRoute(),
      handlers: tourHandlers({
        tourStop: tourStopFixture({ heroImage: null }),
      }),
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Halt 1");
    await expect.element(updateButton()).toBeEnabled();

    await startHeldUpload();

    await expect.element(updateButton(), BUG_ASSERT).toBeDisabled();
  });

  it("[BUG] KB-12006 Pages Update disables Update while a hero image upload is running (AG-UP13)", async () => {
    renderScreen({
      ui: <PageUpdate />,
      route: pageUpdateRoute(),
      handlers: pageHandlers({ page: pageFixture({ heroImage: null }) }),
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Impressum");
    await expect.element(updateButton()).toBeEnabled();

    await startHeldUpload();

    await expect.element(updateButton(), BUG_ASSERT).toBeDisabled();
  });
});
