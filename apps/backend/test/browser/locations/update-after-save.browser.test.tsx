/**
 * Locations Update screen: what the form shows and sends after a save.
 * The save answer carries only a few fields of the location. Apollo merges it into the cached
 * location and the screen's query emits it again. The form must keep what the editor saved (a
 * checked term, a typed street) and the next save must send those values again, not the ones
 * the page was loaded with.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsUpdate } from "~/modules/Locations/Update";
import type { GqlVariables } from "../../support/apollo";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";
import { NO_MAP } from "./helpers";

const SAVED_TITLE = { de: "Haus am See!", en: "House by the lake" };

const renderUpdate = () => {
  mockWindowFetch();
  const stored = locationFixture({ __typename: "Location" });
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: {
      ...locationHandlers({ location: stored }),
      // every field the mutation selects, with __typename: without them Apollo drops the answer
      // and the cached location is never emitted again
      locationUpdate: (vars: GqlVariables) => ({
        data: {
          locationUpdate: {
            __typename: "Location",
            id: vars.id,
            ownerId: stored.ownerId,
            title: SAVED_TITLE,
            slug: stored.slug,
            status: stored.status,
            description: stored.description,
            lastSavedByShareLink: false,
            updatedAt: "2030-01-03T00:00:00.000Z",
          },
        },
      }),
    },
    config: NO_MAP,
  });
};

const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });
const gallery = () => page.getByRole("checkbox", { name: "Gallery" });
const street = () => textbox("Street (1)");
const updateButton = () => page.getByRole("button", { name: "Update" });

const saveWithGalleryAndStreet = async (r: ReturnType<typeof renderUpdate>) => {
  await expect.element(street()).toHaveValue("Unter den Linden");
  await expect.element(gallery()).not.toBeChecked();

  await page.getByText("Gallery", { exact: true }).click();
  await userEvent.fill(street(), "Friedrichstrasse");
  await updateButton().click();
  await expect.poll(() => r.apollo.callsOf("locationUpdate")).toHaveLength(1);
  // the first save does send the term, so the form is the only thing that can lose it
  expect(
    r.apollo.lastCall("locationUpdate")?.variables.data.terms.set
  ).toContainEqual({ id: 102 });
  await expect
    .poll(() => JSON.stringify(r.apollo.client.cache.extract()))
    .toContain("Haus am See!");
};

describe("Locations Update: the form after a save", () => {
  it("[BUG] KB-E6769M a term checked and saved stays checked when the save answer re-emits the cached location", async () => {
    const r = renderUpdate();
    await saveWithGalleryAndStreet(r);

    await expect.element(gallery()).toBeChecked();
    await expect.element(street()).toHaveValue("Friedrichstrasse");
  });

  it("[BUG] KB-E6769M the save after that still sends the checked term", async () => {
    const r = renderUpdate();
    await saveWithGalleryAndStreet(r);

    await userEvent.fill(textbox("Title (de)"), "Haus am See 2");
    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate")).toHaveLength(2);
    const data = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables.data;
    expect(data.terms).toEqual({
      set: expect.arrayContaining([{ id: 102 }]),
    });
    expect(data.address).toMatchObject({ street1: "Friedrichstrasse" });
  });
});
