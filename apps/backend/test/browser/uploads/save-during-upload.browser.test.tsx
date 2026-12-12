/**
 * The Update screens while an image or file upload is still running (owner rule: Update is disabled until the
 * upload has finished, failed or been cancelled). One table row per screen: the five content Update screens
 * (hero image), the two import screens (CSV file) and the profile (profile image). The upload is held with the
 * stub's hold mode (support/uploads.ts), so the screen is checked while the request is provably pending.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Locator } from "vitest/browser";
import type { ReactElement } from "react";
import { DataImportStatus } from "@culturemap/core";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { EventsUpdate } from "~/modules/Events/Update";
import { ToursUpdate } from "~/modules/Tours/Update";
import { UpdateTourStop as TourStopUpdate } from "~/modules/Tours/UpdateTourStop";
import { PagesUpdate } from "~/modules/Pages/Update";
import { EventsImportUpdate } from "~/modules/Events/ImportUpdate";
import { LocationsImportUpdate } from "~/modules/Locations/ImportUpdate";
import { ProfileUpdate } from "~/modules/Profile/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers } from "../../support/apollo";
import {
  importFixture,
  importHandlers,
  importUpdateRoute,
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
  userHandlers,
} from "../../support/data";
import {
  csvFile,
  imageFile,
  importUploadResponse,
  stubUploads,
} from "../../support/uploads";
import {
  eventFixture,
  updateQueryResult,
  updateRoute as eventUpdateRoute,
} from "../events/fixtures";
import {
  BUG_ASSERT,
  NO_MAP,
  csvInput,
  imageInput,
  imageStatusStillUploaded,
  leaveGuardArmed,
  reserveHeaderSpace,
  updateButton,
} from "./helpers";

beforeEach(reserveHeaderSpace);

type Screen = {
  title: string;
  ui: ReactElement;
  route: { route: string; path: string };
  handlers: GqlHandlers;
  /** a text that shows the screen has loaded */
  loaded: { name: string; value: string };
  config?: Record<string, unknown>;
  emailVerified?: "yes";
  /** the file input the upload starts from, and the file it takes */
  input: () => Locator | Promise<Locator>;
  file: () => File;
  /** the answer of the upload route, when the default one does not fit */
  answer?: (up: ReturnType<typeof stubUploads>) => void;
};

const titleDe = { name: "Title (de)", value: "" };
const heroInput = async () => imageInput();
const hero = { input: heroInput, file: () => imageFile() };

const screens: Screen[] = [
  {
    title:
      "Locations Update disables Update while a hero image upload is running (AG-UP13)",
    ui: <LocationsUpdate />,
    route: locationUpdateRoute(),
    handlers: locationHandlers({
      location: locationFixture({ heroImage: null }),
    }),
    loaded: { ...titleDe, value: "Haus am See" },
    config: NO_MAP,
    ...hero,
  },
  {
    title:
      "Events Update disables Update while a hero image upload is running (AG-UP13)",
    ui: <EventsUpdate />,
    route: eventUpdateRoute(),
    handlers: { event: updateQueryResult(eventFixture({ heroImage: null })) },
    loaded: { ...titleDe, value: "Jazzabend" },
    ...hero,
  },
  {
    title:
      "Tours Update disables Update while a hero image upload is running (AG-UP13)",
    ui: <ToursUpdate />,
    route: tourUpdateRoute(),
    handlers: tourHandlers({ tour: tourFixture({ heroImage: null }) }),
    loaded: { ...titleDe, value: "Rundgang Mitte" },
    ...hero,
  },
  {
    title:
      "UpdateTourStop disables Update while a hero image upload is running (AG-UP13)",
    ui: <TourStopUpdate />,
    route: tourStopUpdateRoute(),
    handlers: tourHandlers({ tourStop: tourStopFixture({ heroImage: null }) }),
    loaded: { ...titleDe, value: "Halt 1" },
    ...hero,
  },
  {
    title:
      "Pages Update disables Update while a hero image upload is running (AG-UP13)",
    ui: <PagesUpdate />,
    route: pageUpdateRoute(),
    handlers: pageHandlers({ page: pageFixture({ heroImage: null }) }),
    loaded: { ...titleDe, value: "Impressum" },
    ...hero,
  },
  ...(["event", "location"] as const).map(
    (type): Screen => ({
      title: `${type === "event" ? "Events" : "Locations"} ImportUpdate disables Update while a CSV upload is running`,
      ui: type === "event" ? <EventsImportUpdate /> : <LocationsImportUpdate />,
      route: importUpdateRoute(type),
      handlers: importHandlers({
        type,
        import: importFixture(type, DataImportStatus.CREATED),
      }),
      loaded: {
        name: "Title",
        value: `${type === "event" ? "Event" : "Location"} import`,
      },
      input: csvInput,
      file: () => csvFile(),
      answer: (up) =>
        up.respondWith("import", { data: importUploadResponse(type) }),
    })
  ),
  {
    title:
      "Profile Update disables Update while a profile image upload is running",
    ui: <ProfileUpdate />,
    route: { route: "/profile/update", path: "/profile/update" },
    handlers: userHandlers({ role: "editor" }),
    loaded: { name: "Email Address", value: "editor@test.local" },
    emailVerified: "yes",
    config: { enableProfilePicture: true },
    input: async () => page.getByLabelText(/^Profile Image\s*\*?$/).first(),
    file: () => imageFile(),
  },
  // last: the cancel and success cases below pick rows 0 and 5 by position
  {
    title:
      "Events Update disables Update while a gallery image upload is running (AG-UP13)",
    ui: <EventsUpdate />,
    route: eventUpdateRoute(),
    handlers: { event: updateQueryResult(eventFixture({ images: [] })) },
    loaded: { ...titleDe, value: "Jazzabend" },
    input: async () => {
      const gallery = page.getByRole("group", { name: "Images" });
      await gallery.getByRole("button", { name: "Add Image" }).click();
      return imageInput(gallery);
    },
    file: () => imageFile(),
  },
];

const renderScreen = (s: Screen) => {
  // Tours: the path editor's map style request; all: no network
  mockWindowFetch();
  return renderWithProviders(s.ui, {
    ...s.route,
    user: "editor",
    ...(s.emailVerified ? { emailVerified: s.emailVerified } : {}),
    handlers: { ...s.handlers, imageStatus: imageStatusStillUploaded },
    ...(s.config ? { config: s.config } : {}),
  });
};

/** Hold the upload of the screen at 50 % and check the screen is in that state. */
const startHeldUpload = async (s: Screen) => {
  const up = stubUploads();
  s.answer?.(up);
  const h = up.hold();
  await userEvent.upload(await s.input(), s.file());
  (await h.reached).progress(50, 100);
  await expect.element(page.getByText("50%")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Cancel upload" }))
    .toBeVisible();
  await expect.poll(leaveGuardArmed).toBe(true);
  expect(h.settled).toBe(false);
  return h;
};

const loadedField = (s: Screen) =>
  page.getByRole("textbox", {
    name: s.loaded.name,
    exact: s.loaded.name !== "Title",
  });

describe("Update screens while an upload runs", () => {
  for (const s of screens)
    it(s.title, async () => {
      renderScreen(s);
      await expect.element(loadedField(s)).toHaveValue(s.loaded.value);
      await expect.element(updateButton()).toBeEnabled();

      await startHeldUpload(s);

      await expect.element(updateButton(), BUG_ASSERT).toBeDisabled();
    });

  // the hero image uploader and the CSV file uploader count their uploads separately
  const counted = [screens[0], screens[5]];
  for (const s of counted) {
    it(`${s.title.split(" disables")[0]}: Update is enabled again after the upload was cancelled (the cancel path releases the upload)`, async () => {
      renderScreen(s);
      await expect.element(loadedField(s)).toHaveValue(s.loaded.value);

      await startHeldUpload(s);
      await expect.element(updateButton()).toBeDisabled();
      await page.getByRole("button", { name: "Cancel upload" }).click();

      await expect.element(updateButton()).toBeEnabled();
      await expect.poll(leaveGuardArmed).toBe(false);
    });

    it(`${s.title.split(" disables")[0]}: Update is enabled again after the upload finished (the success path releases the upload)`, async () => {
      renderScreen(s);
      await expect.element(loadedField(s)).toHaveValue(s.loaded.value);

      const h = await startHeldUpload(s);
      await expect.element(updateButton()).toBeDisabled();
      h.release();

      await expect.element(updateButton()).toBeEnabled();
    });
  }
});
