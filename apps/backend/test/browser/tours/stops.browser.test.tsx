/**
 * Tour stop screens (modules/Tours/CreateTourStop.tsx, UpdateTourStop.tsx + forms/TourStopForm.tsx):
 * the location search (components/forms/FieldSingleSelectAutocomplete.tsx, 350 ms debounce from
 * 3 characters, operation `locations`), validation, the `tourStopUpdate` input, and the buttons
 * per role.
 *
 * Already pinned by the smoke `apps/backend/test/browser/smoke/tours-map.browser.test.tsx`:
 * CreateTourStop searches locations and sends `tourStopCreate` with `tourId` and `locationId`;
 * UpdateTourStop loads `tourStopRead` (location, hero image) and sends `tourStopUpdate` with
 * `locationId`.
 *
 * Intro and description are required in the default language of `~/config` (English in the test
 * env), so the tests fill all four rich-text fields when they need a save.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { CreateTourStop } from "~/modules/Tours/CreateTourStop";
import { UpdateTourStop } from "~/modules/Tours/UpdateTourStop";
import { defaultLanguage } from "~/config";
import type { GqlVariables } from "../../support/apollo";
import type { SentCall } from "../../support/sent";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import type { Role } from "../../support/data";
import {
  locationImage,
  tourHandlers,
  tourStopCreateRoute,
  tourStopFixture,
  tourStopUpdateRoute,
} from "../../support/data";
import { BUG_ASSERT, button, cancelEntry, textbox } from "./helpers";

const DEBOUNCE_MS = 350;

afterEach(() => {
  vi.useRealTimers();
});

const renderCreateStop = (user: Role = "editor") =>
  renderWithProviders(<CreateTourStop />, {
    ...tourStopCreateRoute(),
    user,
    handlers: tourHandlers(),
  });

const renderUpdateStop = (
  opts: { user?: Role; tourStop?: Record<string, unknown> } = {}
) =>
  renderWithProviders(<UpdateTourStop />, {
    ...tourStopUpdateRoute(),
    user: opts.user ?? "editor",
    handlers: tourHandlers({ tourStop: opts.tourStop ?? tourStopFixture() }),
  });

const locationSearch = () =>
  page.getByRole("combobox", { name: "Location", exact: true });
/** The form control (Chakra `role="group"`) around an element. */
const groupOf = (el: Element) =>
  page.elementLocator(el.closest('[role="group"]') as HTMLElement);
const searchedTexts = (r: { apollo: { callsOf(n: string): SentCall[] } }) =>
  r.apollo
    .callsOf("locations")
    .map((c) => c.variables.where?.fullText?.contains);

const fillTexts = async () => {
  for (const [name, text] of [
    ["Intro (DE)", "Anriss"],
    ["Intro (EN)", "Teaser"],
    ["Description (DE)", "Beschreibung"],
    ["Description (EN)", "Description"],
  ])
    await userEvent.type(textbox(name), text);
};

describe("CreateTourStop: location search and validation", () => {
  it("the location search starts at 3 characters and sends the text as where.fullText.contains (T-UI14)", async () => {
    const r = renderCreateStop();
    await expect.element(locationSearch()).toBeVisible();

    await userEvent.type(locationSearch(), "Or");
    await userEvent.type(locationSearch(), "t");
    // every keystroke schedules its own search; once the one for "Ort" has run, one for "Or" would have run before it
    await expect.poll(() => searchedTexts(r)).toContain("Ort");
    expect(searchedTexts(r)).not.toContain("Or");
    expect(r.apollo.lastCall("locations")?.variables.where).toEqual({
      fullText: { contains: "Ort", mode: "insensitive" },
    });
    await expect
      .element(page.getByRole("option", { name: "Place 2" }))
      .toBeVisible();
  });

  it("a submit without a chosen location shows an error at the location field and sends nothing (T-UI14)", async () => {
    const r = renderCreateStop();
    await userEvent.type(textbox("Title (de)"), "Halt");
    await userEvent.type(textbox("Title (en)"), "Stop");
    await fillTexts();

    await button("Save").click();

    const field = groupOf(locationSearch().element());
    await expect
      .element(
        field.getByText(
          /Please choose a location|This field is a required field/
        )
      )
      .toBeVisible();
    expect(r.apollo.callsOf("tourStopCreate")).toHaveLength(0);
  });

  it("typing into the stop's location search sends one search, for the full text, once typing stops (T-UI15)", async () => {
    const r = renderCreateStop();
    await expect.element(locationSearch()).toBeVisible();

    // The debounce (lodash) uses setTimeout, clearTimeout and Date.now. Faking exactly these puts the
    // 350 ms window under the test's control: no keystroke can fall outside it, however slow the
    // machine is, because the fake clock stands still while `userEvent` types.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    await userEvent.type(locationSearch(), "Ort Mitte");
    // the fake clock has not moved yet (it moves only while an expect waits): no search was sent
    expect(searchedTexts(r)).toEqual([]);
    await expect.element(locationSearch()).toHaveValue("Ort Mitte");

    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    await expect
      .poll(() => searchedTexts(r), { timeout: 5_000 })
      .toContain("Ort Mitte");
    // "exactly one" needs a quiet period after the search: a further search scheduled by a
    // re-render shows no state to wait for, so the fake clock runs on well past the debounce
    await vi.advanceTimersByTimeAsync(5 * DEBOUNCE_MS);

    expect(searchedTexts(r)).toEqual(["Ort Mitte"]);
  });
});

describe("UpdateTourStop: load and submit", () => {
  it("loads the gallery and submits the gallery images, the hero image and the location (T-UI16)", async () => {
    const r = renderUpdateStop();
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");
    const gallery = page.getByRole("group", { name: "Images" });
    await expect
      .poll(
        () =>
          gallery.getByRole("textbox", { name: "Alternative text (de)" }).all()
            .length
      )
      .toBe(2);
    await expect
      .element(
        gallery.getByRole("textbox", { name: "Alternative text (de)" }).first()
      )
      .toHaveValue("Bild 322");
    await expect
      .element(
        gallery.getByRole("textbox", { name: "Alternative text (de)" }).nth(1)
      )
      .toHaveValue("Bild 323");

    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("tourStopUpdate").length).toBe(1);

    const { id, data } = present(
      r.apollo.lastCall("tourStopUpdate"),
      "the tourStopUpdate call"
    ).variables;
    expect(id).toBe(51);
    expect(data.locationId).toBe(21);
    expect(data.heroImage).toEqual({
      connect: { id: 321 },
      update: {
        cropPosition: 0,
        alt_de: "Bild 321",
        alt_en: "Image 321",
        credits_de: "Fotograf 321",
        credits_en: "Photographer 321",
      },
    });
    expect(data.images.set).toEqual([{ id: 322 }, { id: 323 }]);
    expect(data.images.update).toEqual([
      {
        where: { id: 322 },
        data: {
          orderNumber: 0,
          alt_de: "Bild 322",
          alt_en: "Image 322",
          credits_de: "Fotograf 322",
          credits_en: "Photographer 322",
        },
      },
      {
        where: { id: 323 },
        data: {
          orderNumber: 1,
          alt_de: "Bild 323",
          alt_en: "Image 323",
          credits_de: "Fotograf 323",
          credits_en: "Photographer 323",
        },
      },
    ]);
    expect(data.title).toEqual({ de: "Halt 1", en: "Stop 1" });
  });

  it("sends no heroImage and no images when the stop has none (T-UI16)", async () => {
    const r = renderUpdateStop({
      tourStop: tourStopFixture({ heroImage: null, images: [] }),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");

    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("tourStopUpdate").length).toBe(1);
    const { data } = present(
      r.apollo.lastCall("tourStopUpdate"),
      "the tourStopUpdate call"
    ).variables;
    expect(Object.keys(data)).not.toContain("heroImage");
    expect(Object.keys(data)).not.toContain("images");
    expect(data.locationId).toBe(21);
  });

  it("a hero image without alt text and credits in the default language blocks the save (T-UI16)", async () => {
    const empty = { de: "", en: "" };
    const r = renderUpdateStop({
      tourStop: tourStopFixture({
        heroImage: locationImage(321, {
          alt: empty,
          credits: empty,
          cropPosition: 0,
        }),
      }),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");

    await button("Update").click();

    const hero = page.getByRole("group", { name: "Featured image" });
    await expect
      .element(
        hero.getByRole("textbox", {
          name: `Alternative text (${defaultLanguage})`,
        })
      )
      .toBeInvalid();
    await expect
      .element(
        hero.getByRole("textbox", {
          name: `Copyright information (${defaultLanguage})`,
        })
      )
      .toBeInvalid();
    expect(r.apollo.callsOf("tourStopUpdate")).toHaveLength(0);
  });
});

describe("Tour stop screens: buttons by role", () => {
  it("an editor gets the Cancel button on CreateTourStop and UpdateTourStop (control for T-UI10)", async () => {
    const created = renderCreateStop("editor");
    await expect.element(textbox("Title (de)")).toBeVisible();
    await expect.element(cancelEntry()).toBeVisible();
    created.unmount();

    renderUpdateStop({ user: "editor" });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");
    await expect.element(cancelEntry()).toBeVisible();
  });

  it("a contributor gets the Cancel button on the CreateTourStop screen (T-UI10)", async () => {
    renderCreateStop("contributor");
    await expect.element(textbox("Title (de)")).toBeVisible();
    await expect.element(button("Save")).toBeVisible();

    await expect.element(cancelEntry(), BUG_ASSERT).toBeVisible();
  });

  it("a contributor gets the Cancel button on the UpdateTourStop screen (T-UI10)", async () => {
    renderUpdateStop({ user: "contributor" });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");

    await expect.element(cancelEntry(), BUG_ASSERT).toBeVisible();
  });

  it("a contributor sees the Update button on a stop of an own tour and saving sends tourStopUpdate (T-UI8)", async () => {
    const r = renderUpdateStop({ user: "contributor" });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");

    await expect.element(button("Update"), BUG_ASSERT).toBeVisible();
    await button("Update").click();
    await expect
      .poll(() => r.apollo.lastCall("tourStopUpdate")?.variables)
      .toMatchObject({ id: 51, data: { locationId: 21 } });
  });
});

describe("UpdateTourStop: the form after a save", () => {
  const SAVED_TITLE = { de: "Halt eins", en: "Stop one" };

  it("a meta description saved together with the title stays when the save answer re-emits the cached stop and the next save sends it", async () => {
    // The save answer carries every field the mutation selects, with __typename: without them Apollo
    // drops the answer and the cached stop is never emitted again.
    const stored = tourStopFixture({ __typename: "TourStop" });
    const r = renderWithProviders(<UpdateTourStop />, {
      ...tourStopUpdateRoute(),
      user: "editor",
      handlers: {
        ...tourHandlers({ tourStop: stored }),
        tourStopUpdate: (vars: GqlVariables) => ({
          data: {
            tourStopUpdate: {
              __typename: "TourStop",
              id: vars.id,
              title: SAVED_TITLE,
              number: stored.number,
            },
          },
        }),
      },
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");

    await userEvent.fill(textbox("Title (de)"), "Halt eins");
    await userEvent.fill(textbox("Meta Description (en)"), "About this stop");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("tourStopUpdate")).toHaveLength(1);
    await expect
      .poll(() => JSON.stringify(r.apollo.client.cache.extract()))
      .toContain("Stop one");

    await expect
      .element(textbox("Meta Description (en)"))
      .toHaveValue("About this stop");

    await userEvent.fill(textbox("Title (de)"), "Halt eins 2");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("tourStopUpdate")).toHaveLength(2);
    expect(
      r.apollo.lastCall("tourStopUpdate")?.variables.data.metaDesc
    ).toEqual({ de: "Meta", en: "About this stop" });
  });
});
