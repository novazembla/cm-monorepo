/**
 * Tours Update screen: after a save the screen shows and sends the status the API answered
 * (an owner's save of a published tour goes back to review), not the one that was chosen.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { ToursUpdate } from "~/modules/Tours/Update";
import type { GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import { tourFixture, tourHandlers, tourUpdateRoute } from "../../support/data";

const answerWith = (status: number, vars: GqlVariables) => ({
  data: {
    tourUpdate: {
      id: vars.id,
      title: { de: "Rundgang Mitte", en: "Walk Mitte" },
      slug: { de: "rundgang-mitte", en: "walk-mitte" },
      status,
    },
  },
});

const renderUpdate = (answered: number = PublishStatus.FORREVIEW) => {
  mockWindowFetch();
  const tour = tourFixture({ status: PublishStatus.PUBLISHED });
  return renderWithProviders(<ToursUpdate />, {
    ...tourUpdateRoute(tour.id),
    user: "editor",
    handlers: {
      ...tourHandlers({ tour }),
      tourUpdate: (v: GqlVariables) => answerWith(answered, v),
    },
  });
};

const titleDe = () =>
  page.getByRole("textbox", { name: "Title (de)", exact: true });
const updateButton = () => page.getByRole("button", { name: "Update" });

describe("Tours Update: the status after a save", () => {
  it("the next save sends the status the API answered to the first one, not the one that was sent", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("tourUpdate")).toHaveLength(1);
    expect(r.apollo.lastCall("tourUpdate")?.variables.data.status).toBe(
      PublishStatus.PUBLISHED
    );

    await expect.element(updateButton()).toBeEnabled();
    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("tourUpdate")).toHaveLength(2);
    expect(r.apollo.lastCall("tourUpdate")?.variables.data.status).toBe(
      PublishStatus.FORREVIEW
    );
  });

  it("the Publish status select shows the status the API answered after a save", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("tourUpdate")).toBeDefined();

    await expect
      .poll(
        () =>
          page.getByRole("combobox", { name: "Publish status" }).element()
            .textContent
      )
      .toBe("For review");
  });
});

describe("Tours Update: the leave guard after a save", () => {
  it("is off after a save that stores another status than the one sent (no pending change, no unload prompt)", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("tourUpdate")).toBeDefined();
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
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("tourUpdate")).toBeDefined();
    await expect.poll(() => r.apollo.callsOf("tourUpdate")).toHaveLength(1);

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });
});
