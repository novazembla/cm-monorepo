/**
 * Locations Update screen (modules/Locations/Update.tsx + forms/ModuleForm.tsx), rendered without
 * the map (LocationPicker returns early; lat/lng stay as loaded unless the number inputs change).
 * Load, submit, primary term, role-dependent controls, lat/lng inputs, dirty state, geocoding
 * alternatives, required taxonomy, cache warming and the Preview button.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { Role } from "../../support/data";
import {
  locationFixture,
  locationHandlers,
  locationTaxonomies,
  locationUpdateRoute,
} from "../../support/data";
import {
  BUG_ASSERT,
  NO_MAP,
  OWNER_SELECT_NAME,
  leaveGuardArmed,
  locationCacheWarmingUrls,
} from "./helpers";

const renderUpdate = (
  opts: {
    user?: Role;
    location?: Record<string, unknown>;
    taxonomies?: unknown[];
  } = {}
) => {
  // saving a published location fires 8 cache-warming fetches; keep them off the network
  // (tests that assert them install their own spy first)
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: opts.user ?? "editor",
    handlers: locationHandlers({
      location: opts.location ?? locationFixture(),
      taxonomies: opts.taxonomies,
    }),
    config: NO_MAP,
  });
};

/**
 * "Saved" toasts in Chakra's toast portal. The portal is a singleton outside the rendered tree, so
 * toasts of earlier tests stay for their 6 s, and each toast's text is also copied into a visually
 * hidden live region after a 500 ms debounce: a page-wide text count jumps by several at once.
 * A test takes the toasts present before its save and counts only toast elements added after it.
 */
const savedToasts = (): Element[] =>
  [...document.querySelectorAll('[role="status"], [role="alert"]')].filter(
    (el) =>
      el.textContent?.includes("The data has been saved") &&
      !el.parentElement?.closest('[role="status"], [role="alert"]')
  );
const savedToastsAddedSince = (before: Element[]) => () =>
  savedToasts().filter((el) => !before.includes(el)).length;

const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });
const titleDe = () => textbox("Title (de)");
const updateButton = () => page.getByRole("button", { name: "Update" });
const lastUpdateData = (r: ReturnType<typeof renderUpdate>) =>
  r.apollo.lastCall("locationUpdate")?.variables.data;

const statusSelect = () =>
  page.getByRole("combobox", { name: "Publish status" });
const option = (name: string) =>
  page.getByRole("option", { name, exact: true });
const chooseStatus = async (label: string) => {
  await statusSelect().click();
  await option(label).click();
};

describe("Locations Update: load and submit", () => {
  it("populates address, contact, social media, terms, primary term, hero image, images and the events table (L-UI6)", async () => {
    const r = renderUpdate();

    await expect.element(titleDe()).toHaveValue("Haus am See");
    expect(r.apollo.lastCall("location")?.variables).toEqual({ id: 21 });
    await expect.element(textbox("Slug (en)")).toHaveValue("house-by-the-lake");

    await expect.element(textbox("Street (1)")).toHaveValue("Unter den Linden");
    await expect.element(textbox("Street (2)")).toHaveValue("Hinterhaus");
    await expect.element(textbox("House Number")).toHaveValue("1");
    await expect.element(textbox("Post Code")).toHaveValue("10117");
    await expect.element(textbox("City")).toHaveValue("Berlin");
    await expect.element(textbox("C/O")).toHaveValue("c/o Verein");

    await expect
      .element(textbox("Email address (1)"))
      .toHaveValue("info@example.org");
    await expect
      .element(textbox("Phone number (1)"))
      .toHaveValue("+49 30 123456");
    await expect.element(textbox("Website")).toHaveValue("https://example.org");
    await expect
      .element(textbox("Facebook page"))
      .toHaveValue("https://facebook.com/example");

    await expect
      .element(page.getByRole("checkbox", { name: "Museum" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Children" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Gallery" }))
      .not.toBeChecked();
    // the combobox shows the chosen primary term
    const primary = page.getByRole("combobox", {
      name: "Type of institution (primary term)",
    });
    await expect.element(primary).toBeVisible();
    await expect.element(primary).toHaveValue("Museum");

    await expect
      .element(page.getByRole("spinbutton", { name: "Latitude" }))
      .toHaveValue("52.52000000");
    await expect
      .element(page.getByRole("spinbutton", { name: "Longitude" }))
      .toHaveValue("13.40500000");

    // hero image alt text and credits, and one row per gallery image
    const hero = page.getByRole("group", { name: "Featured image" });
    await expect
      .element(hero.getByRole("textbox", { name: "Alternative text (de)" }))
      .toHaveValue("Bild 301");
    await expect
      .element(
        hero.getByRole("textbox", { name: "Copyright information (de)" })
      )
      .toHaveValue("Fotograf 301");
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
      .toHaveValue("Bild 302");
    await expect
      .element(
        gallery.getByRole("textbox", { name: "Alternative text (de)" }).nth(1)
      )
      .toHaveValue("Bild 303");

    await expect.element(page.getByText("Associated events")).toBeVisible();
    await expect
      .element(page.getByRole("row", { name: /Concert by the lake/ }))
      .toBeVisible();
    await expect
      .element(page.getByRole("row", { name: /Reading/ }))
      .toBeVisible();
  });

  it("submits locationUpdate with terms.set, primary terms, geoCodingInfo, the hero image and the images (L-UI7)", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Haus am See");

    const toastsBefore = savedToasts();
    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("locationUpdate")).toBeDefined();

    const { id, data } = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables;
    expect(id).toBe(21);
    expect(data.owner).toEqual({ connect: { id: 2 } });
    expect(data.status).toBe(PublishStatus.PUBLISHED);
    expect(data.lat).toBeCloseTo(52.52, 6);
    expect(data.lng).toBeCloseTo(13.405, 6);
    expect(data.terms).toEqual({ set: [{ id: 101 }, { id: 111 }] });
    expect(data.primaryTerms).toEqual({ set: [{ id: 101 }] });
    expect(data.geoCodingInfo).toEqual({});
    expect(data.heroImage).toEqual({
      connect: { id: 301 },
      // translated image columns are sent flat (alt_de, credits_en, …)
      update: {
        cropPosition: 0,
        alt_de: "Bild 301",
        alt_en: "Image 301",
        credits_de: "Fotograf 301",
        credits_en: "Photographer 301",
      },
    });
    expect(data.images.set).toEqual([{ id: 302 }, { id: 303 }]);
    expect(data.images.update).toEqual([
      {
        where: { id: 302 },
        data: {
          orderNumber: 0,
          alt_de: "Bild 302",
          alt_en: "Image 302",
          credits_de: "Fotograf 302",
          credits_en: "Photographer 302",
        },
      },
      {
        where: { id: 303 },
        data: {
          orderNumber: 1,
          alt_de: "Bild 303",
          alt_en: "Image 303",
          credits_de: "Fotograf 303",
          credits_en: "Photographer 303",
        },
      },
    ]);
    expect(data.address).toEqual({
      co: "c/o Verein",
      street1: "Unter den Linden",
      street2: "Hinterhaus",
      houseNumber: "1",
      city: "Berlin",
      postCode: "10117",
    });
    expect(data.contactInfo).toEqual({
      email1: "info@example.org",
      email2: "",
      phone1: "+49 30 123456",
      phone2: "",
    });
    expect(data.socialMedia).toEqual({
      facebook: "https://facebook.com/example",
      bluesky: "",
      instagram: "",
      youtube: "",
      website: "https://example.org",
    });
    expect(data.title).toEqual({ de: "Haus am See", en: "House by the lake" });
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBe(1);
  });

  it("a stored twitter link is not shown, Bluesky is, and a save sends the twitter value back with the Bluesky link", async () => {
    const r = renderUpdate({
      location: locationFixture({
        socialMedia: {
          website: "https://example.org",
          facebook: "",
          bluesky: "https://bsky.app/profile/haus.bsky.social",
          instagram: "",
          youtube: "",
          twitter: "https://twitter.com/haus_am_see",
        },
      }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect
      .element(textbox("Bluesky"))
      .toHaveValue("https://bsky.app/profile/haus.bsky.social");
    await expect
      .element(page.getByRole("textbox", { name: "Twitter" }))
      .not.toBeInTheDocument();

    await userEvent.clear(textbox("Bluesky"));
    await userEvent.type(
      textbox("Bluesky"),
      "https://bsky.app/profile/neu.bsky.social"
    );
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.socialMedia).toEqual({
      website: "https://example.org",
      facebook: "",
      bluesky: "https://bsky.app/profile/neu.bsky.social",
      instagram: "",
      youtube: "",
      twitter: "https://twitter.com/haus_am_see",
    });
  });

  it("sends no heroImage when the location has none (L-UI7)", async () => {
    const r = renderUpdate({ location: locationFixture({ heroImage: null }) });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("locationUpdate")).toBeDefined();
    expect(
      Object.keys(present(lastUpdateData(r), "the locationUpdate data"))
    ).not.toContain("heroImage");
  });

  it.each([
    { stored: null, label: "NULL (a public suggestion)" },
    { stored: "", label: "an empty string" },
  ])(
    "a location stored with an agency of $label is saved with an empty agency as NULL",
    async ({ stored }) => {
      const r = renderUpdate({ location: locationFixture({ agency: stored }) });
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await expect.element(textbox("Agency")).toHaveValue("");

      await updateButton().click();

      await expect.poll(() => lastUpdateData(r)).toBeDefined();
      expect(lastUpdateData(r)?.agency).toBeNull();
      await expect
        .element(page.getByText("must be of the type"))
        .not.toBeInTheDocument();
    }
  );

  it("an agency that was typed and then cleared is saved as NULL, not as an empty string", async () => {
    const r = renderUpdate();
    await expect.element(textbox("Agency")).toHaveValue("Agentur");

    await userEvent.clear(textbox("Agency"));
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.agency).toBeNull();
  });

  it("a changed primary term is sent as primaryTerms and added to the terms (L-UI8)", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await page
      .getByRole("combobox", { name: "Type of institution (primary term)" })
      .click();
    await option("Gallery").click();
    await updateButton().click();

    await expect
      .poll(() => lastUpdateData(r)?.primaryTerms)
      .toEqual({ set: [{ id: 102 }] });
    expect(lastUpdateData(r)?.terms).toEqual({
      set: [{ id: 101 }, { id: 111 }, { id: 102 }],
    });
  });

  it("latitude and longitude typed into the number inputs are submitted (L-UI13)", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await userEvent.fill(
      page.getByRole("spinbutton", { name: "Latitude" }),
      "52.5301"
    );
    await userEvent.fill(
      page.getByRole("spinbutton", { name: "Longitude" }),
      "13.4102"
    );
    await updateButton().click();

    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    expect(lastUpdateData(r)?.lat).toBeCloseTo(52.5301, 6);
    expect(lastUpdateData(r)?.lng).toBeCloseTo(13.4102, 6);
  });
});

describe("Locations Update: status options, owner select and buttons by role", () => {
  it("an editor can choose every publish status (L-UI9)", async () => {
    renderUpdate({
      user: "editor",
      location: locationFixture({ status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await statusSelect().click();
    for (const name of [
      "Suggestion",
      "Imported",
      "Imported with warning(s)",
      "Draft",
      "For review",
      "Rejected",
      "Published",
      "Trashed",
    ])
      await expect.element(option(name)).toBeEnabled();
  });

  it("a contributor cannot choose Published or Rejected on an own location (L-UI9)", async () => {
    renderUpdate({
      user: "contributor",
      location: locationFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await statusSelect().click();
    await expect.element(option("Draft")).toBeVisible();
    await expect.element(option("Published"), BUG_ASSERT).toBeDisabled();
    await expect.element(option("Rejected"), BUG_ASSERT).toBeDisabled();
  });

  it("a contributor on an own location cannot choose Suggestion, Imported or Imported with warning(s) (L-UI10)", async () => {
    renderUpdate({
      user: "contributor",
      location: locationFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await statusSelect().click();
    for (const name of ["Draft", "For review", "Trashed"])
      await expect.element(option(name)).toBeVisible();
    for (const name of ["Suggestion", "Imported", "Imported with warning(s)"])
      await expect.element(option(name), BUG_ASSERT).toBeDisabled();
  });

  it("a contributor on an own location sees the Update button (L-UI11)", async () => {
    const r = renderUpdate({
      user: "contributor",
      location: locationFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await expect.element(updateButton()).toBeVisible();
    await updateButton().click();
    await expect
      .poll(() => lastUpdateData(r)?.owner)
      .toEqual({ connect: { id: 3 } });
  });

  it("the owner select is enabled for an editor (L-UI12)", async () => {
    renderUpdate({ user: "editor", location: locationFixture({ ownerId: 3 }) });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await expect
      .element(page.getByRole("combobox", { name: OWNER_SELECT_NAME }))
      .toBeEnabled();
  });

  it("the owner select is disabled for a contributor on another user's location (L-UI12)", async () => {
    renderUpdate({
      user: "contributor",
      location: locationFixture({ ownerId: 2 }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect
      .element(page.getByRole("combobox", { name: OWNER_SELECT_NAME }))
      .toBeVisible();

    await expect
      .element(
        page.getByRole("combobox", { name: OWNER_SELECT_NAME }),
        BUG_ASSERT
      )
      .toBeDisabled();
  });

  it("a contributor on an own location sees the Preview button, and clicking it asks for a ticket for the location path", async () => {
    // a stand-in for the new tab, so no real tab opens (the ticket request itself is unanswered here)
    const tab = {
      document: document.implementation.createHTMLDocument(""),
      opener: window as Window | null,
      close: vi.fn(),
    };
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue(tab as unknown as Window);
    const r = renderUpdate({
      user: "contributor",
      location: locationFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    const preview = page.getByRole("button", { name: "Preview" });
    await expect.element(preview).toBeVisible();

    await preview.click();

    expect(open).toHaveBeenCalledTimes(1);
    await vi.waitFor(() =>
      // the slug of the UI language (English here)
      expect(r.apollo.lastCall("previewTicket")?.variables).toEqual({
        path: "/location/house-by-the-lake",
      })
    );
    open.mockRestore();
  });
});

describe("Locations Update: dirty state", () => {
  it("editing the title arms the leave-page confirmation (control for L-UI16)", async () => {
    renderUpdate();
    await expect.element(titleDe()).toHaveValue("Haus am See");
    expect(leaveGuardArmed()).toBe(false);

    await userEvent.type(titleDe(), " Nord");
    await expect.poll(leaveGuardArmed).toBe(true);
  });

  it("changing only the description arms the leave-page confirmation (L-UI16)", async () => {
    renderUpdate();
    const description = page.getByRole("textbox", {
      name: "Description (DE)",
      exact: true,
    });
    await expect.element(description).toMatchTextContent("Beschreibung");
    expect(leaveGuardArmed()).toBe(false);

    await userEvent.click(description);
    await userEvent.keyboard(" ergänzt");
    await expect
      .element(description)
      .toMatchTextContent("Beschreibung ergänzt");

    await expect.poll(leaveGuardArmed, BUG_ASSERT).toBe(true);
  });
});

describe("Locations Update: geocoding alternatives and taxonomies", () => {
  const alternatives = {
    count: 2,
    geojson: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [13.405, 52.52] },
          properties: { title: "Unter den Linden 1, Berlin", distance: 0.5 },
        },
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [13.38, 52.51] },
          properties: { title: "Unter den Linden 1, Potsdam", distance: 2.25 },
        },
      ],
    },
  };

  it("'Accept choice and remove alternatives' hides them and sends geoCodingInfo without alternatives (L-UI17)", async () => {
    const r = renderUpdate({
      location: locationFixture({ geoCodingInfo: alternatives }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    // one "Use address" button per alternative (the current one disabled)
    await expect
      .poll(
        () => page.getByRole("button", { name: "Use address" }).all().length
      )
      .toBe(2);

    await page
      .getByRole("button", { name: "Accept choice and remove alternatives" })
      .click();
    await expect
      .poll(
        () => page.getByRole("button", { name: "Use address" }).all().length
      )
      .toBe(0);
    await expect.poll(leaveGuardArmed).toBe(true);

    await updateButton().click();
    await expect.poll(() => lastUpdateData(r)).toBeDefined();
    const sent = lastUpdateData(r)?.geoCodingInfo;
    // the screen sends the string "{}" today; what matters is that no alternatives are left
    expect(typeof sent === "string" ? JSON.parse(sent) : sent).toEqual({});
  });

  it("a required taxonomy without a checked term shows an error at its group and sends nothing (L-UI18)", async () => {
    const taxonomies = locationTaxonomies({ audience: { isRequired: true } });
    const r = renderUpdate({
      location: locationFixture({
        terms: [
          {
            id: 101,
            name: { de: "Museum", en: "Museum" },
            slug: { de: "museum", en: "museum" },
          },
        ],
      }),
      taxonomies,
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await updateButton().click();

    const group = page.getByRole("group", { name: /Audience/ });
    await expect
      .element(
        group.getByText(
          /This field is a required field|Please select at least one item/
        )
      )
      .toBeVisible();
    await expect
      .element(group.getByRole("checkbox", { name: "Children" }))
      .toBeInvalid();
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);

    await group.getByText("Adults", { exact: true }).click();
    await updateButton().click();
    await expect
      .poll(() => lastUpdateData(r)?.terms)
      .toEqual({ set: [{ id: 101 }, { id: 112 }] });
  });
});

describe("Locations Update: cache warming after saving", () => {
  it("setting Published and saving requests the 8 frontend URLs (L-UI19)", async () => {
    const fetchSpy = mockWindowFetch();
    const r = renderUpdate({
      location: locationFixture({ status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await chooseStatus("Published");
    await updateButton().click();

    await expect
      .poll(() => lastUpdateData(r)?.status)
      .toBe(PublishStatus.PUBLISHED);
    await expect.poll(() => fetchSpy.mock.calls.length).toBe(8);
    expect(fetchSpy.mock.calls.map((c) => String(c[0]))).toEqual(
      locationCacheWarmingUrls("haus-am-see", "house-by-the-lake")
    );
  });

  it("saving a Draft location that stays Draft requests no frontend URL (control for L-UI19b)", async () => {
    const fetchSpy = mockWindowFetch();
    const r = renderUpdate({
      location: locationFixture({ status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    const toastsBefore = savedToasts();
    await updateButton().click();
    await expect
      .poll(() => lastUpdateData(r)?.status)
      .toBe(PublishStatus.DRAFT);
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("changing a published location to Draft and saving also requests the frontend URLs (L-UI19b)", async () => {
    const fetchSpy = mockWindowFetch();
    const r = renderUpdate({
      location: locationFixture({ status: PublishStatus.PUBLISHED }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await chooseStatus("Draft");
    await updateButton().click();
    await expect
      .poll(() => lastUpdateData(r)?.status)
      .toBe(PublishStatus.DRAFT);

    await expect.poll(() => fetchSpy.mock.calls.length, BUG_ASSERT).toBe(8);
  });
});
