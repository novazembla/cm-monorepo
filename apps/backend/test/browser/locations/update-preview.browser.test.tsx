/**
 * Locations Update screen: the Preview button with unsaved changes asks to save first, and "Save
 * and preview" opens the preview of the saved record only after a successful save.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers, GqlVariables } from "../../support/apollo";
import {
  locationFixture,
  locationHandlers,
  locationTaxonomies,
  locationUpdateRoute,
} from "../../support/data";
import { stubUploads, imageFile } from "../../support/uploads";
import { imageInput, imageStatusStillUploaded } from "../uploads/helpers";
import { NO_MAP } from "./helpers";

const ticketAnswer = {
  data: {
    previewTicket: {
      __typename: "PreviewTicket",
      ticket: "v1.sealed",
      expires: "2030-01-01T00:00:00.000Z",
    },
  },
};

/** A stand-in for the new tab and for the form post into it; both are restored after each test. */
const stubTab = (log: string[] = []) => {
  const tab = {
    document: document.implementation.createHTMLDocument(""),
    opener: window as Window | null,
    close: vi.fn(),
  };
  const open = vi.spyOn(window, "open").mockImplementation(() => {
    log.push("open");
    return tab as unknown as Window;
  });
  const posted: string[][] = [];
  vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(function (
    this: HTMLFormElement
  ) {
    posted.push([...new FormData(this).values()].map(String));
  });
  return { tab, open, posted };
};

afterEach(() => {
  vi.restoreAllMocks();
});

const renderUpdate = (
  extra: GqlHandlers = {},
  opts: {
    taxonomies?: ReturnType<typeof locationTaxonomies>;
    location?: Record<string, unknown>;
  } = {}
) => {
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: {
      ...locationHandlers({
        location: opts.location ?? locationFixture(),
        taxonomies: opts.taxonomies,
      }),
      previewTicket: ticketAnswer,
      ...extra,
    },
    config: NO_MAP,
  });
};

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });
const slugEn = () =>
  page.getByRole("textbox", { name: "Slug (en)", exact: true });
const previewButton = () => page.getByRole("button", { name: "Preview" });
const dialog = () => page.getByRole("alertdialog");
const saveAndPreview = () =>
  dialog().getByRole("button", { name: "Save and preview" });

const savedAnswer = (slug: Record<string, string>) => ({
  locationUpdate: (v: GqlVariables) => ({
    data: {
      locationUpdate: {
        id: v.id,
        ownerId: 2,
        title: {},
        slug,
        status: 1,
        description: {},
      },
    },
  }),
});

describe("Locations Update: Preview with unsaved changes", () => {
  it("opens the preview at once while the form is unchanged", async () => {
    const { open, posted } = stubTab();
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await previewButton().click();

    await vi.waitFor(() => expect(posted).toEqual([["v1.sealed"]]));
    expect(open).toHaveBeenCalledTimes(1);
    expect(r.apollo.lastCall("previewTicket")?.variables).toEqual({
      path: "/location/house-by-the-lake",
    });
    expect(page.getByRole("alertdialog").elements()).toHaveLength(0);
  });

  it("asks first when the form has unsaved changes; Cancel saves nothing and opens no tab", async () => {
    const { open } = stubTab();
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await userEvent.type(titleDe(), " Nord");

    await previewButton().click();

    await expect.element(dialog()).toBeVisible();
    await expect.element(page.getByText("Unsaved changes")).toBeVisible();
    await dialog().getByRole("button", { name: "Cancel" }).click();

    await expect.poll(() => dialog().elements().length).toBe(0);
    expect(open).not.toHaveBeenCalled();
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);
    expect(r.apollo.callsOf("previewTicket")).toHaveLength(0);
    // the edit is still in the form
    await expect.element(titleDe()).toHaveValue("Haus am See Nord");
  });

  it("Save and preview opens the tab in the click, saves, then posts the ticket for the saved slug", async () => {
    const { open, posted } = stubTab();
    const r = renderUpdate(
      savedAnswer({ de: "haus-am-teich", en: "house-by-the-pond" })
    );
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await slugEn().fill("house-by-the-pond");

    await previewButton().click();
    await saveAndPreview().click();

    await vi.waitFor(() => expect(posted).toEqual([["v1.sealed"]]));
    expect(open).toHaveBeenCalledTimes(1);
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(1);
    expect(r.apollo.lastCall("previewTicket")?.variables).toEqual({
      path: "/location/house-by-the-pond",
    });
    // the save ran before the ticket was asked for
    const order = r.apollo.calls.map((c) => c.operationName);
    expect(order.indexOf("locationUpdate")).toBeLessThan(
      order.indexOf("previewTicket")
    );
  });

  it("opens the tab in the click, before the save request is sent", async () => {
    const log: string[] = [];
    stubTab(log);
    renderUpdate({
      locationUpdate: (v: GqlVariables) => {
        log.push("locationUpdate");
        return savedAnswer({ de: "a", en: "house-by-the-lake" }).locationUpdate(
          v
        );
      },
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await userEvent.type(titleDe(), " Nord");

    await previewButton().click();
    await saveAndPreview().click();

    await vi.waitFor(() => expect(log).toContain("locationUpdate"));
    expect(log).toEqual(["open", "locationUpdate"]);
  });

  it("Preview is disabled while an image upload is running", async () => {
    stubTab();
    const up = stubUploads();
    const h = up.hold();
    renderUpdate(
      { imageStatus: imageStatusStillUploaded },
      { location: locationFixture({ heroImage: null }) }
    );
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect.element(previewButton()).toBeEnabled();

    await userEvent.upload(imageInput(), imageFile());
    await h.reached;

    await expect.element(previewButton()).toBeDisabled();
  });

  it("a failed save closes the tab and asks for no ticket", async () => {
    const { tab, open, posted } = stubTab();
    const r = renderUpdate({
      locationUpdate: () => ({
        errors: [{ message: "Internal server error" }],
      }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await userEvent.type(titleDe(), " Nord");

    await previewButton().click();
    await saveAndPreview().click();

    await vi.waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
    expect(open).toHaveBeenCalledTimes(1);
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(1);
    expect(r.apollo.callsOf("previewTicket")).toHaveLength(0);
    expect(posted).toHaveLength(0);
    await expect.element(page.getByText(/Something went wrong/)).toBeVisible();
  });

  it("a validation error sends no save, closes the tab and shows the form's error", async () => {
    const { tab, posted } = stubTab();
    const r = renderUpdate(
      {},
      {
        // no audience term is checked, and the audience group is required
        taxonomies: locationTaxonomies({ audience: { isRequired: true } }),
        location: locationFixture({
          terms: [
            {
              id: 101,
              name: { de: "Museum", en: "Museum" },
              slug: { de: "museum", en: "museum" },
            },
          ],
        }),
      }
    );
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await userEvent.type(titleDe(), " Nord");

    await previewButton().click();
    await saveAndPreview().click();

    await vi.waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
    expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);
    expect(r.apollo.callsOf("previewTicket")).toHaveLength(0);
    expect(posted).toHaveLength(0);
    await expect
      .element(
        page
          .getByRole("group", { name: /Audience/ })
          .getByText(
            /This field is a required field|Please select at least one item/
          )
      )
      .toBeVisible();
  });
});
