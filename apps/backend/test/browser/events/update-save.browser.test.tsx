/**
 * WP6 browser: Events Update screen – save flows (taxonomies, primary terms, cache warming,
 * location autocomplete, dirty-form guard).
 * Test plan Appendix F: UI-c16, UI-c17, UI-c18, UI-c19, UI-c20, UI-c30.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsUpdate } from "~/modules/Events/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers, GqlVariables } from "../../support/apollo";
import {
  BUG_ASSERT,
  eventFixture,
  eventTypeTaxonomy,
  updateQueryResult,
  updateRoute,
} from "./fixtures";

const okUpdate = (vars: GqlVariables) => ({
  data: { eventUpdate: { id: vars.id } },
});

const renderUpdate = (
  event: Record<string, unknown>,
  taxonomies = [eventTypeTaxonomy()],
  extra: GqlHandlers = {}
) => {
  // saving a published event fires 8 cache-warming fetches; keep them off the network
  // (tests that assert them install their own spy first)
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    // the place section's map would fetch its style through the same spy
    config: { mapStyleUrl: "" },
    handlers: {
      event: updateQueryResult(event, taxonomies),
      eventUpdate: okUpdate,
      ...extra,
    },
  });
};

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });
const updateButton = () => page.getByRole("button", { name: "Update" });

// VITE_FRONTEND_URL in the browser project (packages/api/test/support/env.ts, TEST_VITE_ENV)
const FRONTEND = "http://127.0.0.1:9";
const cacheWarmingUrls = (slugDe: string, slugEn: string) => [
  `${FRONTEND}/veranstaltung/${slugDe}`,
  `${FRONTEND}/en/event/${slugEn}`,
  `${FRONTEND}/en/veranstaltung/${slugDe}`,
  `${FRONTEND}/event/${slugEn}`,
  `${FRONTEND}/veranstaltungen`,
  `${FRONTEND}/events`,
  `${FRONTEND}`,
  `${FRONTEND}/en`,
];

const chooseStatus = async (label: string) => {
  await page.getByRole("combobox", { name: "Publish status" }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
};

describe("Events Update: taxonomies", () => {
  it("UI-c16 a required taxonomy without a checked term shows an error at the group and sends nothing", async () => {
    const r = renderUpdate(eventFixture({ terms: [] }), [
      eventTypeTaxonomy({ isRequired: true }),
    ]);
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await updateButton().click();

    const group = page.getByRole("group", { name: /Event type/ });
    // wording not fixed by the plan: today yup's "This field is a required field"; the code also
    // defines "Please select at least one item" (validation.array.minOneItem) for this case
    await expect
      .element(
        group.getByText(
          /This field is a required field|Please select at least one item/
        )
      )
      .toBeVisible();
    await expect
      .element(group.getByRole("checkbox", { name: "Concert" }))
      .toBeInvalid();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);

    // checking a term clears the error and the save goes through
    await group.getByText("Theatre").click();
    await updateButton().click();
    await expect
      .poll(() => r.apollo.lastCall("eventUpdate")?.variables.data.terms)
      .toEqual({ set: [{ id: 2 }] });
  });

  it("the primary term chosen for a taxonomy with collectPrimaryTerm is saved as primaryTerms", async () => {
    const r = renderUpdate(
      eventFixture({
        terms: [
          {
            id: 1,
            name: { de: "Konzert", en: "Concert" },
            slug: { de: "konzert", en: "concert" },
          },
          {
            id: 2,
            name: { de: "Theater", en: "Theatre" },
            slug: { de: "theater", en: "theatre" },
          },
        ],
      }),
      [eventTypeTaxonomy({ collectPrimaryTerm: true })]
    );
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await page
      .getByRole("combobox", { name: "Event type (primary term)" })
      .click();
    await page.getByRole("option", { name: "Theatre", exact: true }).click();
    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.terms).toEqual({
      set: [{ id: 1 }, { id: 2 }],
    });

    // same shape as the Locations module sends (mapPrimaryTermsToData("set", …))
    expect(
      r.apollo.lastCall("eventUpdate")?.variables.data.primaryTerms
    ).toEqual({ set: [{ id: 2 }] });
  });
});

describe("Events Update: cache warming after publishing", () => {
  it("UI-c18 setting Published and saving requests the 8 frontend URLs", async () => {
    const fetchSpy = mockWindowFetch();
    const r = renderUpdate(eventFixture({ status: PublishStatus.DRAFT }));
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await chooseStatus("Published");
    await updateButton().click();

    await expect
      .poll(() => r.apollo.lastCall("eventUpdate")?.variables.data.status)
      .toBe(PublishStatus.PUBLISHED);
    await expect.poll(() => fetchSpy.mock.calls.length).toBe(8);
    expect(fetchSpy.mock.calls.map((c) => String(c[0]))).toEqual(
      cacheWarmingUrls("jazzabend", "jazz-night")
    );
  });

  it("changing a published event to Draft and saving also requests the frontend URLs", async () => {
    const fetchSpy = mockWindowFetch();
    const r = renderUpdate(eventFixture({ status: PublishStatus.PUBLISHED }));
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await chooseStatus("Draft");
    await updateButton().click();
    await expect
      .poll(() => r.apollo.lastCall("eventUpdate")?.variables.data.status)
      .toBe(PublishStatus.DRAFT);

    await expect.poll(() => fetchSpy.mock.calls.length, BUG_ASSERT).toBe(8);
  });
});

describe("Events Update: location autocomplete", () => {
  it("UI-c20 typing 3 characters queries locations by fullText; choosing one sets the location", async () => {
    const r = renderUpdate(eventFixture(), [eventTypeTaxonomy()], {
      locations: {
        data: {
          locations: {
            totalCount: 1,
            locations: [
              { id: 5, title: { de: "Kulturhaus", en: "Culture house" } },
            ],
          },
        },
      },
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    const input = page.getByRole("combobox", { name: "Location", exact: true });
    await userEvent.type(input, "Cul");
    await expect
      .poll(() => r.apollo.lastCall("locations")?.variables)
      .toEqual({
        where: { fullText: { contains: "Cul", mode: "insensitive" } },
      });

    await page.getByRole("option", { name: "Culture house" }).click();
    await expect
      .element(page.getByText("Culture house", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Clear selected element" }))
      .toBeVisible();

    await updateButton().click();
    await expect
      .poll(() => r.apollo.lastCall("eventUpdate")?.variables.data.locations)
      .toEqual({ set: { id: 5 } });
  });
});

describe("Events Update: unsaved-changes guard", () => {
  // FormNavigationBlock guards in-app navigation with react-router's `useBlocker` (answered with
  // the browser's `window.confirm`) and arms the browser's leave-page confirmation
  // (window.onbeforeunload) from the same `shouldBlock` flag; these tests observe the armed
  // handler. The in-app dialog is covered by e2e P10 (WP7).
  const guardArmed = () => typeof window.onbeforeunload === "function";

  it("UI-c30 (control) editing the title arms the leave-page confirmation", async () => {
    renderUpdate(eventFixture());
    await expect.element(titleDe()).toHaveValue("Jazzabend");
    expect(guardArmed()).toBe(false);

    await userEvent.type(titleDe(), " live");
    await expect.poll(guardArmed).toBe(true);
    expect((window.onbeforeunload as unknown as () => string)()).toBe(
      "It looks like you've unsaved changes. Leave without saving?"
    );
  });

  it("changing only the description arms the leave-page confirmation", async () => {
    renderUpdate(eventFixture());
    const description = page.getByRole("textbox", {
      name: "Description (DE)",
      exact: true,
    });
    await expect.element(description).toMatchTextContent("Beschreibung");
    expect(guardArmed()).toBe(false);

    await userEvent.click(description);
    await userEvent.keyboard(" ergänzt");
    await expect
      .element(description)
      .toMatchTextContent("Beschreibung ergänzt");

    await expect.poll(guardArmed, BUG_ASSERT).toBe(true);
  });

  it("changing only the owner select arms the leave-page confirmation", async () => {
    renderUpdate(eventFixture());
    await expect.element(titleDe()).toHaveValue("Jazzabend");
    expect(guardArmed()).toBe(false);

    await page.getByRole("combobox", { name: "Owner" }).click();
    await page
      .getByRole("option", { name: "Contributor Test", exact: true })
      .click();
    await expect
      .element(page.getByRole("combobox", { name: "Owner" }))
      .toHaveValue("Contributor Test");

    await expect.poll(guardArmed, BUG_ASSERT).toBe(true);
  });
});
