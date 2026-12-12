/**
 * The most images a gallery holds (components/forms/FieldImages.tsx `maxImages`, validation/rules.ts
 * `galleryImagesRule`): locations and events hold ten, the gallery of a tour stop has no limit. At ten rows the
 * two add controls are disabled and a note says why. The API checks the limit too; the form is the first check.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { ReactElement } from "react";
import { defaultLanguage } from "~/config/internationalization";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { EventsUpdate } from "~/modules/Events/Update";
import { UpdateTourStop } from "~/modules/Tours/UpdateTourStop";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers } from "../../support/apollo";
import {
  locationFixture,
  locationHandlers,
  locationImage,
  locationUpdateRoute,
  tourHandlers,
  tourStopFixture,
  tourStopUpdateRoute,
} from "../../support/data";
import { imageFile, stubUploads } from "../../support/uploads";
import {
  eventFixture,
  updateQueryResult,
  updateRoute as eventUpdateRoute,
} from "../events/fixtures";
import {
  NO_MAP,
  PROCESSING,
  imageInput,
  imageStatusStillUploaded,
  reserveHeaderSpace,
  updateButton,
} from "./helpers";

// the language whose image texts are required (VITE_DEFAULT_LANGUAGE)
const REQ = defaultLanguage;

beforeEach(reserveHeaderSpace);

const images = (count: number) =>
  Array.from({ length: count }, (_, i) => locationImage(500 + i));

const gallery = () => page.getByRole("group", { name: "Images" });
const rowCount = () =>
  gallery().getByRole("textbox", { name: "Alternative text (de)" }).all()
    .length;
const addImage = () => gallery().getByRole("button", { name: "Add Image" });
const addBelow = () =>
  gallery().getByRole("button", {
    name: "Add a new image below the current one",
  });
const note = () => gallery().getByText("At most 10 images");

type Screen = {
  name: string;
  ui: ReactElement;
  route: { route: string; path: string };
  handlers: (count: number) => GqlHandlers;
  config?: Record<string, unknown>;
  loaded: { name: string; value: string };
  update: string;
};

const screens: Screen[] = [
  {
    name: "Locations Update",
    ui: <LocationsUpdate />,
    route: locationUpdateRoute(),
    handlers: (count) =>
      locationHandlers({
        location: locationFixture({ images: images(count) }),
      }),
    config: NO_MAP,
    loaded: { name: "Title (de)", value: "Haus am See" },
    update: "locationUpdate",
  },
  {
    name: "Events Update",
    ui: <EventsUpdate />,
    route: eventUpdateRoute(),
    handlers: (count) => ({
      event: updateQueryResult(eventFixture({ images: images(count) })),
    }),
    config: { mapStyleUrl: "" },
    loaded: { name: "Title (de)", value: "Jazzabend" },
    update: "eventUpdate",
  },
];

const renderScreen = (
  ui: ReactElement,
  route: { route: string; path: string },
  handlers: GqlHandlers,
  config?: Record<string, unknown>
) => {
  // a save of a published record fires the cache-warming fetches
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(ui, {
    ...route,
    user: "editor",
    handlers: { ...handlers, imageStatus: imageStatusStillUploaded },
    ...(config ? { config } : {}),
  });
};

describe.each(screens)("$name: ten images", (s) => {
  const render = (count: number) =>
    renderScreen(s.ui, s.route, s.handlers(count), s.config);

  it("with ten images 'Add image' and 'add one below' are disabled, with a note", async () => {
    render(10);
    await expect.poll(rowCount).toBe(10);

    await expect.element(addImage()).toBeDisabled();
    await expect.element(note()).toBeVisible();
    expect(addBelow().all()).toHaveLength(10);
    for (const button of addBelow().all())
      await expect.element(button).toBeDisabled();
  });

  it("with nine images they stay enabled, and the tenth slot turns them off", async () => {
    render(9);
    await expect.poll(rowCount).toBe(9);
    await expect.element(addImage()).toBeEnabled();
    for (const button of addBelow().all())
      await expect.element(button).toBeEnabled();
    expect(note().elements()).toHaveLength(0);

    await addBelow().first().click();

    await expect.poll(rowCount).toBe(10);
    await expect.element(addImage()).toBeDisabled();
    await expect.element(note()).toBeVisible();
  });

  it("a gallery that holds more than ten (stored before the limit) is not saved, and the form says why", async () => {
    const r = render(11);
    await expect.poll(rowCount).toBe(11);

    await updateButton().click();

    await expect
      .element(
        gallery().getByText(
          "This field must have less than or equal to 10 items"
        )
      )
      .toBeVisible();
    expect(r.apollo.callsOf(s.update)).toHaveLength(0);
  });
});

describe("UpdateTourStop: a gallery without a limit", () => {
  const renderStop = (count: number) =>
    renderScreen(
      <UpdateTourStop />,
      tourStopUpdateRoute(),
      tourHandlers({ tourStop: tourStopFixture({ images: images(count) }) })
    );

  it("with ten images a tour stop can still add an eleventh, and saves it", async () => {
    const up = stubUploads();
    const r = renderStop(10);
    await expect.poll(rowCount).toBe(10);

    // no limit: the controls stay enabled and there is no note
    await expect.element(addImage()).toBeEnabled();
    for (const button of addBelow().all())
      await expect.element(button).toBeEnabled();
    expect(note().elements()).toHaveLength(0);

    await addImage().click();
    await expect.poll(rowCount).toBe(11);
    await userEvent.upload(imageInput(gallery()), imageFile());
    await expect.element(gallery().getByText(PROCESSING)).toBeVisible();
    expect(up.last()?.connectWith).toEqual({
      tourStops: { connect: { id: 51 } },
    });
    await userEvent.fill(
      gallery()
        .getByRole("textbox", { name: `Alternative text (${REQ})` })
        .nth(10),
      "Elftes Bild"
    );
    await userEvent.fill(
      gallery()
        .getByRole("textbox", { name: `Copyright information (${REQ})` })
        .nth(10),
      "Fotografin"
    );
    await updateButton().click();

    await expect
      .poll(
        () => r.apollo.lastCall("tourStopUpdate")?.variables.data.images?.set
      )
      .toHaveLength(11);
    await expect.element(addImage()).toBeEnabled();
  });
});
