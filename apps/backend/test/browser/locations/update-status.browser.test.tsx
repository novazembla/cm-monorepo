/**
 * Locations Update screen: after a save the screen shows and sends the status the API answered
 * (an owner's save of a published location goes back to review), not the one that was chosen.
 */
import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { LocationsUpdate } from "~/modules/Locations/Update";
import type { GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";
import { NO_MAP } from "./helpers";

const answerWith = (status: number, vars: GqlVariables) => ({
  data: {
    locationUpdate: {
      id: vars.id,
      ownerId: 2,
      title: { de: "Haus am See", en: "House by the lake" },
      slug: { de: "haus-am-see", en: "house-by-the-lake" },
      status,
      description: { de: "", en: "" },
    },
  },
});

const renderUpdate = (answered: number = PublishStatus.FORREVIEW) => {
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: {
      ...locationHandlers({
        location: locationFixture({ status: PublishStatus.PUBLISHED }),
      }),
      locationUpdate: (v: GqlVariables) => answerWith(answered, v),
    },
    config: NO_MAP,
  });
};

const updateButton = () => page.getByRole("button", { name: "Update" });

describe("Locations Update: the status after a save", () => {
  it("the next save sends the status the API answered to the first one, not the one that was sent", async () => {
    const r = renderUpdate();
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Haus am See");

    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate")).toHaveLength(1);
    expect(r.apollo.lastCall("locationUpdate")?.variables.data.status).toBe(
      PublishStatus.PUBLISHED
    );

    await expect.element(updateButton()).toBeEnabled();
    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate")).toHaveLength(2);
    expect(r.apollo.lastCall("locationUpdate")?.variables.data.status).toBe(
      PublishStatus.FORREVIEW
    );
  });

  it("the Publish status select shows the status the API answered after a save", async () => {
    const r = renderUpdate();
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Haus am See");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("locationUpdate")).toBeDefined();

    await expect
      .poll(
        () =>
          page.getByRole("combobox", { name: "Publish status" }).element()
            .textContent
      )
      .toBe("For review");
  });
});

describe("Locations Update: the leave guard after a save", () => {
  it("is off after a save that stores another status than the one sent (no pending change, no unload prompt)", async () => {
    const r = renderUpdate();
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Haus am See");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("locationUpdate")).toBeDefined();
    await expect
      .poll(
        () =>
          page.getByRole("combobox", { name: "Publish status" }).element()
            .textContent
      )
      .toBe("For review");

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });

  it("is off after a save that stores the status that was sent", async () => {
    const r = renderUpdate(PublishStatus.PUBLISHED);
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)", exact: true }))
      .toHaveValue("Haus am See");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("locationUpdate")).toBeDefined();
    await expect.poll(() => r.apollo.callsOf("locationUpdate")).toHaveLength(1);

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });
});
