/**
 * The read-error state of the content Update screens (components/modules/ModulePage.tsx with the
 * `isError` flag and the sub-navigation's submit button `isDisabled: !!error`): a read query
 * answered with errors shows the "We are sorry" message, no form, and a disabled Update button.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { Update as LocationsUpdate } from "~/modules/Locations/Update";
import { Update as EventsUpdate } from "~/modules/Events/Update";
import { Update as ToursUpdate } from "~/modules/Tours/Update";
import { renderWithProviders } from "../../support/render";
import {
  locationHandlers,
  locationUpdateRoute,
  tourHandlers,
  tourUpdateRoute,
} from "../../support/data";
import { updateRoute as eventUpdateRoute } from "../events/fixtures";
import { READ_ERROR, button, gqlError } from "./helpers";

const NO_MAP = { mapStyleUrl: "" };

const expectReadErrorState = async () => {
  await expect
    .element(page.getByText("We are sorry", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText(READ_ERROR, { exact: false }))
    .toBeVisible();
  expect(
    page.getByRole("textbox", { name: "Title (de)" }).elements()
  ).toHaveLength(0);
  await expect.element(button("Update")).toBeDisabled();
};

describe("Update screens: a failed read query", () => {
  it("a Locations Update whose read query answers with errors shows 'We are sorry', no form and a disabled Update (AG-CM1)", async () => {
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: { ...locationHandlers(), location: gqlError() },
      config: NO_MAP,
    });
    await expect.poll(() => r.apollo.callsOf("location").length).toBe(1);

    await expectReadErrorState();
  });

  it("an Events Update whose read query answers with errors shows 'We are sorry', no form and a disabled Update (AG-CM2)", async () => {
    const r = renderWithProviders(<EventsUpdate />, {
      ...eventUpdateRoute(),
      handlers: { event: gqlError() },
    });
    await expect.poll(() => r.apollo.callsOf("event").length).toBe(1);

    await expectReadErrorState();
  });

  it("a Tours Update whose read query answers with errors shows 'We are sorry', no form and a disabled Update (AG-CM2)", async () => {
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers: { ...tourHandlers(), tour: gqlError() },
      config: NO_MAP,
    });
    await expect.poll(() => r.apollo.callsOf("tour").length).toBe(1);

    await expectReadErrorState();
  });
});
