/**
 * The event form's "Place" section (modules/Events/forms/EventPlaceSection.tsx, forms/eventPlace.ts,
 * Create.tsx and Update.tsx): the full address, the switch for an own place and, behind it, the point on the map,
 * the directions and the place terms.
 *
 * Targets:
 * - apps/backend/src/modules/Events/forms/EventPlaceSection.tsx › EventPlaceSection
 * - apps/backend/src/modules/Events/forms/eventPlace.ts › eventPlaceToFormValues, eventPlaceFromFormValues
 * - apps/backend/src/modules/Events/hooks/usePlaceTaxonomies.ts › usePlaceTaxonomies
 *
 * The settings carry a full `taxMapping` and `eventPlaceTermId` (the term "Event location"). Most cases run
 * with `mapStyleUrl: ""` (the picker builds no map); the case that types a coordinate runs the real map.
 * Selector names: packages/api/test/support/README.md, "Selector names (Events form)".
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsCreate } from "~/modules/Events/Create";
import { EventsUpdate } from "~/modules/Events/Update";
import type { GqlHandlers, GqlVariables } from "../../support/apollo";
import { settingsState } from "../../support/data";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  eventFixture,
  eventTypeTaxonomy,
  getSwitch,
  toggleSwitch,
  updateQueryResult,
  updateRoute,
} from "./fixtures";
import { present } from "../../support/narrow";

const NO_MAP = { mapStyleUrl: "" };
const SWITCH = "Own place on the map (event location)";

const term = (id: number, de: string, en = de) => ({
  id,
  name: { de, en },
});

/** The taxonomies as `placeTaxonomies` answers them: three mapped ones, the event type and one unmapped. */
const PLACE_TAXONOMIES = [
  {
    id: 10,
    name: { de: "Einrichtungsart", en: "Type of institution" },
    terms: [
      term(1001, "Veranstaltungsort", "Event location"),
      term(1002, "Museum"),
      term(1003, "Schauspielhaus", "Playhouse"),
    ],
  },
  {
    id: 12,
    name: { de: "Organisationsart", en: "Type of organisation" },
    terms: [term(1201, "Verein", "Association")],
  },
  {
    id: 11,
    name: { de: "Zielgruppe", en: "Target audience" },
    terms: [
      term(1101, "Kinder", "Children"),
      term(1102, "Senioren", "Seniors"),
    ],
  },
  {
    id: 1,
    name: { de: "Veranstaltungsart", en: "Event type" },
    terms: [term(1, "Konzert", "Concert")],
  },
  {
    id: 14,
    name: { de: "Barrierefreiheit", en: "Accessibility" },
    terms: [term(1401, "Rollstuhlgerecht", "Wheelchair access")],
  },
];

const MAPPING = {
  typeOfInstitution: "10",
  typeOfOrganisation: "12",
  targetAudience: "11",
  eventType: "1",
  accessibility: "14",
};

const placeSettings = (
  overrides: Record<string, unknown> = {}
): ReturnType<typeof settingsState> =>
  settingsState({
    taxMapping: MAPPING,
    eventPlaceTermId: "1001",
    ...overrides,
  });

const placeTaxonomiesHandler = {
  placeTaxonomies: {
    data: { taxonomies: { taxonomies: PLACE_TAXONOMIES } },
  },
};

const STORED_PLACE = {
  hasOwnPlace: true,
  fullAddress: {
    street1: "Hauptstrasse",
    houseNumber: "12a",
    postCode: "10115",
    city: "Berlin",
  },
  lat: 52.52,
  lng: 13.405,
  directions: "Take the U2 to Rosenthaler Platz",
  placeTerms: [{ id: 1002 }, { id: 1101 }],
};

const okUpdate = (vars: GqlVariables) => ({
  data: { eventUpdate: { id: vars.id } },
});

const renderUpdate = (
  opts: {
    user?: "editor" | "contributor" | "administrator";
    event?: Record<string, unknown>;
    settings?: ReturnType<typeof settingsState>;
    config?: Record<string, unknown>;
    handlers?: GqlHandlers;
  } = {}
) => {
  mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: opts.user ?? "editor",
    settings: opts.settings ?? placeSettings(),
    config: opts.config ?? NO_MAP,
    handlers: {
      event: updateQueryResult(opts.event ?? eventFixture()),
      eventUpdate: okUpdate,
      ...placeTaxonomiesHandler,
      ...opts.handlers,
    },
  });
};

const renderCreate = (
  opts: {
    settings?: ReturnType<typeof settingsState>;
    config?: Record<string, unknown>;
  } = {}
) =>
  renderWithProviders(<EventsCreate />, {
    route: "/events/create",
    path: "/events/create",
    user: "editor",
    settings: opts.settings ?? placeSettings(),
    config: opts.config ?? NO_MAP,
    handlers: {
      event: { data: { moduleTaxonomies: [eventTypeTaxonomy()] } },
      eventCreate: { data: { eventCreate: { id: 77 } } },
      ...placeTaxonomiesHandler,
    },
  });

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });
const updateButton = () => page.getByRole("button", { name: "Update" });
const saveDraft = () => page.getByRole("button", { name: "Save draft" });

const street1 = () => page.getByRole("textbox", { name: "Street (1)" });
const houseNumber = () => page.getByRole("textbox", { name: "House Number" });
const street2 = () => page.getByRole("textbox", { name: "Street (2)" });
const careOf = () => page.getByRole("textbox", { name: "C/O" });
const postCode = () => page.getByRole("textbox", { name: "Post Code" });
const city = () => page.getByRole("textbox", { name: "City" });
const latitude = () => page.getByRole("spinbutton", { name: "Latitude" });
const longitude = () => page.getByRole("spinbutton", { name: "Longitude" });
const directions = () =>
  page.getByRole("textbox", { name: "Directions", exact: true });

/** The visible label text of a field (with its star when it has one). */
const labelOf = (id: string) =>
  document.querySelector(`label[for="${id}"]`)?.textContent ?? "";
const hasStar = (id: string) => /\*$/.test(labelOf(id).trim());

const lastUpdateData = (r: ReturnType<typeof renderUpdate>) =>
  r.apollo.lastCall("eventUpdate")?.variables.data;

const formLoaded = async () => {
  await expect.element(titleDe()).toHaveValue("Jazzabend");
  await expect.element(street1()).toBeVisible();
};

describe("Events form: the place section with the own place off", () => {
  it("shows the full address without stars and hides the point, the directions and the place terms", async () => {
    renderUpdate();
    await formLoaded();

    for (const field of [
      street1(),
      houseNumber(),
      street2(),
      careOf(),
      postCode(),
      city(),
    ])
      await expect.element(field).toBeVisible();
    for (const id of [
      "street1",
      "houseNumber",
      "street2",
      "co",
      "postCode",
      "city",
    ])
      expect(hasStar(id), id).toBe(false);
    await expect.element(getSwitch(SWITCH)).not.toBeChecked();

    await expect.element(latitude()).not.toBeInTheDocument();
    await expect.element(longitude()).not.toBeInTheDocument();
    await expect.element(directions()).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("checkbox", { name: "Museum" }))
      .not.toBeInTheDocument();
  });

  it("saves hasOwnPlace false, the empty address and no point", async () => {
    const r = renderUpdate();
    await formLoaded();

    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)).toMatchObject({
      hasOwnPlace: false,
      fullAddress: {},
      directions: null,
      lat: null,
      lng: null,
      placeTerms: { set: [] },
    });
  });

  it("keeps the venue select and the free-text address editor in the section", async () => {
    renderUpdate();
    await formLoaded();

    const place = page.getByRole("group", { name: "Place", exact: true });
    await expect
      .element(place.getByRole("combobox", { name: "Location", exact: true }))
      .toBeVisible();
    await expect
      .element(place.getByRole("textbox", { name: "Address", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("group", { name: "Full address" }))
      .toBeVisible();
  });
});

describe("Events form: the switch for an own place", () => {
  it("switching on adds the stars on the required fields, switching off takes them away", async () => {
    renderUpdate();
    await formLoaded();

    await toggleSwitch(SWITCH);
    await expect.element(getSwitch(SWITCH)).toBeChecked();

    await expect.element(latitude()).toBeVisible();
    for (const id of [
      "street1",
      "houseNumber",
      "postCode",
      "city",
      "lat",
      "lng",
    ])
      await expect.poll(() => hasStar(id), { message: id }).toBe(true);
    for (const id of ["street2", "co"]) expect(hasStar(id), id).toBe(false);

    await toggleSwitch(SWITCH);
    for (const id of [
      "street1",
      "houseNumber",
      "postCode",
      "city",
      "lat",
      "lng",
    ])
      await expect.poll(() => hasStar(id), { message: id }).toBe(false);
  });

  it("switching on shows the point, the directions and the place terms of the mapped taxonomies", async () => {
    renderUpdate();
    await formLoaded();

    await toggleSwitch(SWITCH);

    await expect.element(latitude()).toBeVisible();
    await expect.element(longitude()).toBeVisible();
    await expect.element(directions()).toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Museum" }))
      .toBeVisible();
  });

  it("an own place without its required fields is not saved and shows a message at each of the six fields; switching off takes the messages away and the save goes through", async () => {
    const r = renderUpdate();
    await formLoaded();

    await toggleSwitch(SWITCH);
    await updateButton().click();

    for (const field of [
      street1(),
      houseNumber(),
      postCode(),
      city(),
      latitude(),
      longitude(),
    ])
      await expect.element(field).toBeInvalid();
    for (const field of [street1(), houseNumber(), postCode(), city()])
      await expect.element(field).toHaveAccessibleDescription(/required/i);
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
    await expect.element(street2()).not.toBeInvalid();
    await expect.element(careOf()).not.toBeInvalid();

    await toggleSwitch(SWITCH);
    await expect.element(street1()).not.toBeInvalid();
    await expect.element(houseNumber()).not.toBeInvalid();
    await expect.element(postCode()).not.toBeInvalid();
    await expect.element(city()).not.toBeInvalid();
    expect(
      document.querySelectorAll('[role="group"] [aria-live]:not(:empty)')
    ).toHaveLength(0);

    await updateButton().click();
    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.hasOwnPlace).toBe(false);
  });

  it("blank text does not fill a required address field", async () => {
    const r = renderUpdate();
    await formLoaded();

    await toggleSwitch(SWITCH);
    await userEvent.fill(street1(), "   ");
    await userEvent.fill(houseNumber(), "12a");
    await userEvent.fill(postCode(), "10115");
    await userEvent.fill(city(), "Berlin");
    await userEvent.fill(latitude(), "52.52");
    await userEvent.fill(longitude(), "13.405");
    await updateButton().click();

    await expect.element(street1()).toBeInvalid();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });

  it("a coordinate out of range blocks the save, also after the own place was switched off again", async () => {
    const r = renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();

    await userEvent.fill(latitude(), "95");
    await toggleSwitch(SWITCH);
    await updateButton().click();

    await expect
      .poll(() => r.apollo.callsOf("event").length)
      .toBeGreaterThan(0);
    // the form stays: no save, and (hidden) no extra message
    await expect
      .poll(() => document.querySelectorAll('[aria-invalid="true"]').length)
      .toBeGreaterThan(0);
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });
});

describe("Events form: switching the own place off keeps what is stored", () => {
  it("a suggestion keeps its stored directions: hidden while the place is off, shown when it is switched on", async () => {
    renderUpdate({
      event: eventFixture({
        status: PublishStatus.SUGGESTION,
        meta: { isSuggestion: true },
        directions: "Ring the bell at the side door",
        fullAddress: { street1: "Nebenstrasse", city: "Berlin" },
        hasOwnPlace: false,
      }),
    });
    await expect.element(street1()).toHaveValue("Nebenstrasse");
    await expect.element(directions()).not.toBeInTheDocument();

    await toggleSwitch(SWITCH);

    await expect
      .element(directions())
      .toHaveTextContent("Ring the bell at the side door");
  });

  it("switching off and saving sends the stored point, directions and place terms and hasOwnPlace false, without a question", async () => {
    const r = renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();
    await expect.element(getSwitch(SWITCH)).toBeChecked();
    await expect.element(latitude()).toHaveValue("52.52000000");

    await toggleSwitch(SWITCH);
    await expect.element(getSwitch(SWITCH)).not.toBeChecked();
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)).toMatchObject({
      hasOwnPlace: false,
      lat: 52.52,
      lng: 13.405,
      directions: "Take the U2 to Rosenthaler Platz",
      fullAddress: STORED_PLACE.fullAddress,
      placeTerms: { set: [{ id: 1002 }, { id: 1101 }] },
    });
  });

  it("switching off and on again shows the same values", async () => {
    renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();

    await toggleSwitch(SWITCH);
    await toggleSwitch(SWITCH);

    await expect.element(latitude()).toHaveValue("52.52000000");
    await expect.element(longitude()).toHaveValue("13.40500000");
    await expect
      .element(directions())
      .toHaveTextContent("Take the U2 to Rosenthaler Platz");
    await expect
      .element(page.getByRole("checkbox", { name: "Museum" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Children" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Seniors" }))
      .not.toBeChecked();
  });

  it("with the real map: a latitude typed while the place is on survives switching off and on, and is sent", async () => {
    const r = renderUpdate({
      event: eventFixture(STORED_PLACE),
      config: {},
    });
    await formLoaded();
    await expect.element(latitude()).toHaveValue("52.52000000");

    await userEvent.fill(latitude(), "52.6");
    await toggleSwitch(SWITCH);
    await toggleSwitch(SWITCH);

    await expect.element(latitude()).toHaveValue("52.60000000");
    await updateButton().click();
    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.lat).toBeCloseTo(52.6, 6);
    expect(lastUpdateData(r)?.lng).toBeCloseTo(13.405, 6);
    expect(lastUpdateData(r)?.hasOwnPlace).toBe(true);
  });
});

describe("Events form: the place terms", () => {
  it("offers the three mapped taxonomies and shows the fixed term ticked and disabled in its own group", async () => {
    renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();

    for (const name of [
      "Museum",
      "Playhouse",
      "Association",
      "Children",
      "Seniors",
    ])
      await expect.element(page.getByRole("checkbox", { name })).toBeVisible();
    // the event type's own term sits in the form's event-term group, not in the place terms
    await expect
      .element(page.getByRole("checkbox", { name: "Wheelchair access" }))
      .not.toBeInTheDocument();
    const fixed = page.getByRole("checkbox", { name: "Event location" });
    await expect.element(fixed).toBeChecked();
    await expect.element(fixed).toBeDisabled();
    await expect.element(fixed).not.toHaveAccessibleDescription(/\S/);
    await expect
      .element(
        page
          .getByRole("group", { name: "Type of institution" })
          .getByRole("checkbox", { name: "Event location" })
      )
      .toBeVisible();
    await expect
      .element(page.getByText("Comes with the own place"))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByText("Always set: Event location"))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("group", { name: "Type of institution" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("group", { name: "Type of organisation" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("group", { name: "Target audience" }))
      .toBeVisible();
  });

  it("a term checked in the form is sent in set; the event's own terms stay in terms", async () => {
    const r = renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();

    await page.getByText("Association", { exact: true }).click();
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.placeTerms).toEqual({
      set: [{ id: 1002 }, { id: 1201 }, { id: 1101 }],
    });
    expect(lastUpdateData(r)?.terms).toEqual({ set: [{ id: 1 }] });
  });

  it("a stored term of a taxonomy that is not mapped (any more) stays in set", async () => {
    const r = renderUpdate({
      event: eventFixture({
        ...STORED_PLACE,
        placeTerms: [{ id: 1002 }, { id: 1401 }, { id: 1001 }],
      }),
    });
    await formLoaded();

    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.placeTerms.set).toEqual(
      expect.arrayContaining([{ id: 1002 }, { id: 1401 }, { id: 1001 }])
    );
    expect(lastUpdateData(r)?.placeTerms.set).toHaveLength(3);
  });

  it("without a mapped place taxonomy the section says so and offers no groups", async () => {
    renderUpdate({
      event: eventFixture(STORED_PLACE),
      settings: placeSettings({
        taxMapping: {
          ...MAPPING,
          typeOfInstitution: "",
          typeOfOrganisation: "",
          targetAudience: "",
        },
      }),
    });
    await formLoaded();

    await expect
      .element(
        page.getByText("No taxonomies are mapped for places in the settings.")
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Museum" }))
      .not.toBeInTheDocument();
  });

  it("a failed taxonomy query does not block the form, and a stored term is kept", async () => {
    const r = renderUpdate({
      event: eventFixture(STORED_PLACE),
      handlers: {
        placeTaxonomies: { errors: [{ message: "taxonomies unavailable" }] },
      },
    });
    await formLoaded();

    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.placeTerms.set).toEqual(
      expect.arrayContaining([{ id: 1002 }, { id: 1101 }])
    );
  });

  it("a failed taxonomy query does not claim that no taxonomies are mapped", async () => {
    renderUpdate({
      event: eventFixture(STORED_PLACE),
      handlers: {
        placeTaxonomies: { errors: [{ message: "taxonomies unavailable" }] },
      },
    });
    await formLoaded();

    await expect
      .element(
        page.getByText("No taxonomies are mapped for places in the settings.")
      )
      .not.toBeInTheDocument();
  });
});

describe("Events form: the full address", () => {
  it("loads from the stored full address and the untouched form is not dirty", async () => {
    renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();

    await expect.element(street1()).toHaveValue("Hauptstrasse");
    await expect.element(houseNumber()).toHaveValue("12a");
    await expect.element(postCode()).toHaveValue("10115");
    await expect.element(city()).toHaveValue("Berlin");
    await expect.element(street2()).toHaveValue("");
    await expect.element(careOf()).toHaveValue("");

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });

  it("an event without a place is not dirty after the load either", async () => {
    renderUpdate();
    await formLoaded();

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });

  it("with the real map and a point of null as the API sends it: the untouched form is not dirty", async () => {
    renderUpdate({ config: {} });
    await formLoaded();
    await expect
      .poll(() => !!document.querySelector(".leaflet-container"), {
        timeout: 5_000,
      })
      .toBe(true);

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });

  it("with the real map and a point of null as the API sends it: an edit that is undone leaves the form not dirty", async () => {
    renderUpdate({ config: {} });
    await formLoaded();
    await expect
      .poll(() => !!document.querySelector(".leaflet-container"), {
        timeout: 5_000,
      })
      .toBe(true);

    await userEvent.fill(city(), "Potsdam");
    await expect.poll(() => window.onbeforeunload).not.toBeNull();
    await userEvent.clear(city());

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });

  it("clearing every field sends the empty address", async () => {
    const r = renderUpdate({
      event: eventFixture({ ...STORED_PLACE, hasOwnPlace: false }),
    });
    await formLoaded();

    for (const field of [street1(), houseNumber(), postCode(), city()])
      await userEvent.clear(field);
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.fullAddress).toEqual({});
  });

  it("a changed field is sent with the other stored fields", async () => {
    const r = renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();

    await userEvent.fill(city(), "Potsdam");
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.fullAddress).toEqual({
      ...STORED_PLACE.fullAddress,
      city: "Potsdam",
    });
  });
});

describe("Events form: roles", () => {
  it("a contributor sees the section on their own event and saves it", async () => {
    const r = renderUpdate({
      user: "contributor",
      event: eventFixture({
        ...STORED_PLACE,
        ownerId: 3,
        status: PublishStatus.DRAFT,
      }),
    });
    await formLoaded();
    await expect.element(getSwitch(SWITCH)).toBeVisible();
    await expect.element(latitude()).toBeVisible();

    await userEvent.fill(city(), "Potsdam");
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)).toMatchObject({
      hasOwnPlace: true,
      fullAddress: { ...STORED_PLACE.fullAddress, city: "Potsdam" },
    });
  });
});

describe("Events form: creating an event with an own place", () => {
  it("sends the full address, the switch, the point, the directions and the place terms", async () => {
    const r = renderCreate();
    await expect
      .element(page.getByRole("checkbox", { name: "Concert" }))
      .toBeVisible();
    await userEvent.fill(titleDe(), "Neues Konzert");
    await userEvent.fill(
      page.getByRole("textbox", { name: "Slug (de)" }),
      "neues-konzert"
    );
    await userEvent.click(
      page.getByRole("textbox", { name: "Description (DE)", exact: true })
    );
    await userEvent.keyboard("Ein Abend");

    await toggleSwitch(SWITCH);
    await userEvent.fill(street1(), "Hauptstrasse");
    await userEvent.fill(houseNumber(), "12a");
    await userEvent.fill(postCode(), "10115");
    await userEvent.fill(city(), "Berlin");
    await userEvent.fill(latitude(), "52.52");
    await userEvent.fill(longitude(), "13.405");
    await userEvent.click(directions());
    await userEvent.keyboard("Take the U2");
    await page.getByText("Museum", { exact: true }).click();
    await saveDraft().click();

    await expect.poll(() => r.apollo.callsOf("eventCreate").length).toBe(1);
    const data = present(
      r.apollo.lastCall("eventCreate"),
      "the eventCreate call"
    ).variables.data;
    expect(data).toMatchObject({
      hasOwnPlace: true,
      fullAddress: {
        street1: "Hauptstrasse",
        houseNumber: "12a",
        postCode: "10115",
        city: "Berlin",
      },
      directions: "<p>Take the U2</p>",
      placeTerms: { connect: [{ id: 1002 }] },
    });
    expect(data.lat).toBeCloseTo(52.52, 6);
    expect(data.lng).toBeCloseTo(13.405, 6);
  });

  it("with the own place on, the pre-filled city passes and the other required address fields keep their stars and messages", async () => {
    const r = renderCreate();
    await expect
      .element(page.getByRole("checkbox", { name: "Concert" }))
      .toBeVisible();
    await expect.element(city()).toHaveValue("Berlin");

    await toggleSwitch(SWITCH);
    for (const id of ["street1", "houseNumber", "postCode", "city"])
      await expect.poll(() => hasStar(id), { message: id }).toBe(true);
    await saveDraft().click();

    for (const field of [street1(), houseNumber(), postCode()]) {
      await expect.element(field).toBeInvalid();
      await expect.element(field).toHaveAccessibleDescription(/required/i);
    }
    await expect.element(city()).not.toBeInvalid();
    expect(r.apollo.callsOf("eventCreate")).toHaveLength(0);
  });

  it("an empty form still saves with the place off (three messages as before)", async () => {
    const r = renderCreate();
    await expect
      .element(page.getByRole("checkbox", { name: "Concert" }))
      .toBeVisible();

    await saveDraft().click();

    await expect
      .poll(() => page.getByText(/This field is a required field/).all().length)
      .toBe(3);
    expect(r.apollo.callsOf("eventCreate")).toHaveLength(0);
  });
});

const ADDRESS_DESCRIPTION =
  "Old free-text address. The full address above is preferred and the website shows it first. Imported berlin.de events fill only this field.";

/** The accessible names of the buttons of the directions editor's toolbar. */
const directionsToolbar = () => {
  const editor = directions().element().closest(".editor");
  return [...(editor?.querySelectorAll("button") ?? [])].map(
    (button) => button.getAttribute("aria-label") ?? ""
  );
};

describe("Events form: the free-text address", () => {
  it("says what the field is, and the editor is described by it", async () => {
    renderUpdate();
    await formLoaded();

    await expect.element(page.getByText(ADDRESS_DESCRIPTION)).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Address", exact: true }))
      .toHaveAccessibleDescription(ADDRESS_DESCRIPTION);
  });
});

describe("Events form: the directions editor", () => {
  it("is one field named Directions, with bold, italic, line break and link, and no heading or list", async () => {
    renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();

    await expect.element(directions()).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: /Directions \(/ }))
      .not.toBeInTheDocument();

    const buttons = directionsToolbar();
    for (const name of [
      "Format text bold",
      "Format text italic",
      "Add a new line",
      "Add link",
    ])
      expect(buttons).toContain(name);
    expect(buttons.filter((name) => /H2|H3|heading|list/i.test(name))).toEqual(
      []
    );
  });

  it("sends the formatted text as HTML", async () => {
    const r = renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();
    // the editor holds the stored text; a new paragraph with a bold word comes after it
    await userEvent.click(directions());
    await userEvent.keyboard("{Enter}");
    await page
      .elementLocator(directions().element().closest(".editor") as Element)
      .getByRole("button", { name: "Format text bold" })
      .click();
    await userEvent.keyboard("Bring a ticket");
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.directions).toBe(
      "<p>Take the U2 to Rosenthaler Platz</p><p><strong>Bring a ticket</strong></p>"
    );
  });

  it("sends null when the editor is emptied", async () => {
    const r = renderUpdate({
      event: eventFixture({ ...STORED_PLACE, directions: "<p>x</p>" }),
    });
    await formLoaded();
    await userEvent.click(directions());
    await userEvent.keyboard("{Backspace}");
    await expect.element(directions()).toHaveTextContent("");
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.directions).toBeNull();
  });

  it("loads stored plain text as one paragraph and keeps its line breaks", async () => {
    renderUpdate({
      event: eventFixture({
        ...STORED_PLACE,
        directions: "Take the U2 & walk\nthen turn <left>",
      }),
    });
    await formLoaded();

    await expect
      .element(directions())
      .toHaveTextContent("Take the U2 & walkthen turn <left>");
    const editor = directions().element();
    expect(editor.querySelectorAll("p")).toHaveLength(1);
    expect(editor.querySelectorAll("p br")).toHaveLength(1);
  });

  it("counts the visible text in the badge, not the tags", async () => {
    renderUpdate({
      event: eventFixture({
        ...STORED_PLACE,
        directions: "<p><strong>A</strong><br>B</p><p><em>C</em></p>",
      }),
    });
    await formLoaded();

    await expect
      .element(page.getByText("3/2000 characters", { exact: true }))
      .toBeVisible();
  });

  it("runs nothing that is stored in the directions while the form checks them", async () => {
    const w = window as unknown as Record<string, unknown>;
    delete w.__dirXss;
    const r = renderUpdate({
      event: eventFixture({
        ...STORED_PLACE,
        directions: '<p>Hi</p><img src=x onerror="window.__dirXss=1">',
      }),
    });
    await formLoaded();
    await userEvent.click(street1());
    await userEvent.click(city());
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    // an image that failed to load fires its error handler by now: give the page the same chance
    await new Promise<void>((done) => {
      const probe = new Image();
      probe.onload = () => done();
      probe.onerror = () => done();
      probe.src = "x";
    });
    expect(w.__dirXss).toBeUndefined();
  });

  it("refuses more than 2000 visible characters with the limit message", async () => {
    const r = renderUpdate({
      event: eventFixture({
        ...STORED_PLACE,
        directions: `<p><strong>${"x".repeat(2001)}</strong></p>`,
      }),
    });
    await formLoaded();
    await updateButton().click();

    await expect
      .element(page.getByText(/at most 2000 characters/).first())
      .toBeVisible();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });
});

describe("Events form: the fixed place term", () => {
  it("is never sent when the form is saved", async () => {
    const r = renderUpdate({ event: eventFixture(STORED_PLACE) });
    await formLoaded();
    await expect
      .element(page.getByRole("checkbox", { name: "Event location" }))
      .toBeChecked();
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.placeTerms.set).toEqual([
      { id: 1002 },
      { id: 1101 },
    ]);
  });

  it("is never sent when an event is created", async () => {
    const r = renderCreate();
    await expect
      .element(page.getByRole("checkbox", { name: "Concert" }))
      .toBeVisible();
    await userEvent.fill(titleDe(), "Neues Konzert");
    await userEvent.fill(
      page.getByRole("textbox", { name: "Slug (de)" }),
      "neues-konzert"
    );
    await userEvent.click(
      page.getByRole("textbox", { name: "Description (DE)", exact: true })
    );
    await userEvent.keyboard("Ein Abend");

    await toggleSwitch(SWITCH);
    await expect
      .element(page.getByRole("checkbox", { name: "Event location" }))
      .toBeDisabled();
    await userEvent.fill(street1(), "Hauptstrasse");
    await userEvent.fill(houseNumber(), "12a");
    await userEvent.fill(postCode(), "10115");
    await userEvent.fill(city(), "Berlin");
    await userEvent.fill(latitude(), "52.52");
    await userEvent.fill(longitude(), "13.405");
    await page.getByText("Museum", { exact: true }).click();
    await saveDraft().click();

    await expect.poll(() => r.apollo.callsOf("eventCreate").length).toBe(1);
    expect(r.apollo.lastCall("eventCreate")?.variables.data.placeTerms).toEqual(
      { connect: [{ id: 1002 }] }
    );
  });

  it("stays a line of text when its taxonomy is not shown", async () => {
    renderUpdate({
      event: eventFixture(STORED_PLACE),
      settings: placeSettings({
        taxMapping: { ...MAPPING, typeOfInstitution: "" },
      }),
    });
    await formLoaded();

    await expect
      .element(page.getByText("Always set: Event location"))
      .toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Event location" }))
      .not.toBeInTheDocument();
  });
});
