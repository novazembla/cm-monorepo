/**
 * Events Update screen: the validation follows the event the screen shows.
 * The screen stays mounted when the route's id changes (history back or forward between two
 * edit pages), so a required-taxonomy rule set for the first event must not stay in force for
 * the second one when its query answers the taxonomy as not required.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { EventsUpdate } from "~/modules/Events/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  eventFixture,
  eventTypeTaxonomy,
  updateQueryResult,
  updateRoute,
} from "./fixtures";

const FIRST = 12;
const SECOND = 13;

const renderUpdate = () => {
  mockWindowFetch();
  const required = updateQueryResult(eventFixture({ id: FIRST, terms: [] }), [
    eventTypeTaxonomy({ isRequired: true }),
  ]);
  const notRequired = updateQueryResult(
    eventFixture({
      id: SECOND,
      title: { de: "Bluesabend", en: "Blues night" },
      slug: { de: "bluesabend", en: "blues-night" },
      terms: [],
    }),
    [eventTypeTaxonomy({ isRequired: false })]
  );
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(FIRST),
    user: "editor",
    handlers: {
      event: (vars) => (vars.id === SECOND ? notRequired : required),
      eventUpdate: (vars) => ({ data: { eventUpdate: { id: vars.id } } }),
    },
  });
};

describe("Events Update: the validation after the route's id changes", () => {
  it("a taxonomy that is not required for the second event does not refuse its save", async () => {
    const r = renderUpdate();
    const titleDe = page.getByRole("textbox", { name: "Title (de)" });
    await expect.element(titleDe).toHaveValue("Jazzabend");
    const group = page.getByRole("group", { name: /Event type/ });
    await expect.element(group).toBeVisible();

    // the first event's rule is in force
    await page.getByRole("button", { name: "Update" }).click();
    await expect
      .element(
        group.getByText(
          /This field is a required field|Please select at least one item/
        )
      )
      .toBeVisible();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);

    r.history.push(`/events/update/${SECOND}`);
    await expect.element(titleDe).toHaveValue("Bluesabend");

    await page.getByRole("button", { name: "Update" }).click();

    await expect.poll(() => r.apollo.callsOf("eventUpdate")).toHaveLength(1);
    expect(r.apollo.lastCall("eventUpdate")?.variables.id).toBe(SECOND);
    await expect
      .element(
        page
          .getByRole("group", { name: /Event type/ })
          .getByText(
            /This field is a required field|Please select at least one item/
          )
      )
      .not.toBeInTheDocument();
  });
});
