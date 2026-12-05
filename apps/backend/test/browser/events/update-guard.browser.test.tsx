/**
 * Events Update screen: after a save the leave guard is off (the form has no pending change), also when
 * the API stored another status than the one that was sent.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsUpdate } from "~/modules/Events/Update";
import type { GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import { eventFixture, updateQueryResult, updateRoute } from "./fixtures";

const answer = (status: number) => (vars: GqlVariables) => ({
  data: {
    eventUpdate: {
      id: vars.id,
      ownerId: 2,
      title: { de: "Jazzabend", en: "Jazz night" },
      slug: { de: "jazzabend", en: "jazz-night" },
      status,
      description: { de: "", en: "" },
      socialMedia: {},
    },
  },
});

const renderUpdate = (answered: number) => {
  mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    handlers: {
      event: updateQueryResult(
        eventFixture({ status: PublishStatus.PUBLISHED })
      ),
      eventUpdate: answer(answered),
    },
  });
};

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });
const updateButton = () => page.getByRole("button", { name: "Update" });

describe("Events Update: the leave guard after a save", () => {
  it("is off after a save that stores another status than the one sent (no pending change, no unload prompt)", async () => {
    const r = renderUpdate(PublishStatus.FORREVIEW);
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await updateButton().click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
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
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate")).toHaveLength(1);

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });
});
