/**
 * Locations Create screen (modules/Locations/Create.tsx + forms/ModuleForm.tsx), rendered
 * without the map (LocationPicker returns early; lat/lng come from the number inputs).
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { LocationsCreate } from "~/modules/Locations/Create";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import type { GqlHandler } from "../../support/apollo";
import { LOCATION_CREATE_ROUTE, locationHandlers } from "../../support/data";
import { NO_MAP, savedToasts, savedToastsAddedSince } from "./helpers";

const renderCreate = (locationCreate?: GqlHandler) => {
  const handlers = locationHandlers();
  return renderWithProviders(<LocationsCreate />, {
    ...LOCATION_CREATE_ROUTE,
    user: "editor",
    handlers: locationCreate ? { ...handlers, locationCreate } : handlers,
    config: NO_MAP,
  });
};

const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });
const spin = (name: "Latitude" | "Longitude") =>
  page.getByRole("spinbutton", { name });
const saveDraft = () => page.getByRole("button", { name: "Save draft" });
const WRITE_ERROR =
  "Something went wrong and the needed information could not be processed. Please try again later";

const fillRequired = async () => {
  await expect
    .element(page.getByRole("checkbox", { name: "Children" }))
    .toBeVisible();
  await userEvent.fill(textbox("Title (de)"), "Neuer Ort");
  await userEvent.fill(textbox("Title (en)"), "New place");
  await userEvent.fill(textbox("Slug (de)"), "neuer-ort");
  await userEvent.fill(textbox("Slug (en)"), "new-place");
  await userEvent.fill(textbox("Street (1)"), "Unter den Linden");
  await userEvent.fill(textbox("House Number"), "7");
  await userEvent.fill(textbox("Post Code"), "10117");
  await userEvent.fill(textbox("City"), "Berlin");
  await userEvent.fill(spin("Latitude"), "52.51");
  await userEvent.fill(spin("Longitude"), "13.39");
};

describe("Locations Create", () => {
  it("submitting the empty form shows errors on titles, slugs, address and lat/lng and sends nothing (L-UI1)", async () => {
    const r = renderCreate();
    await expect
      .element(page.getByRole("checkbox", { name: "Children" }))
      .toBeVisible();

    await saveDraft().click();

    for (const name of [
      "Title (de)",
      "Title (en)",
      "Slug (de)",
      "Slug (en)",
      "Street (1)",
      "House Number",
      "Post Code",
    ]) {
      await expect.element(textbox(name), { timeout: 3000 }).toBeInvalid();
    }
    await expect.element(spin("Latitude")).toBeInvalid();
    await expect.element(spin("Longitude")).toBeInvalid();
    // optional fields stay valid
    await expect.element(textbox("Street (2)")).not.toBeInvalid();
    expect(r.apollo.callsOf("locationCreate")).toHaveLength(0);
  });

  it("a filled form sends one locationCreate with owner, Draft, lat/lng, terms incl. the primary term and the address, contact and social fields (L-UI2)", async () => {
    const r = renderCreate();
    await fillRequired();
    await userEvent.fill(textbox("Email address (1)"), "info@example.org");
    await userEvent.fill(textbox("Phone number (1)"), "+49 30 1");
    await userEvent.fill(textbox("Website"), "https://example.org");
    await page.getByText("Children", { exact: true }).click();
    await page
      .getByRole("combobox", { name: "Type of institution (primary term)" })
      .click();
    await page.getByRole("option", { name: "Gallery", exact: true }).click();

    await saveDraft().click();
    await expect.poll(() => r.apollo.callsOf("locationCreate").length).toBe(1);

    const data = present(
      r.apollo.lastCall("locationCreate"),
      "the locationCreate call"
    ).variables.data;
    expect(data.owner).toEqual({ connect: { id: 2 } });
    expect(data.status).toBe(PublishStatus.DRAFT);
    expect(data.lat).toBeCloseTo(52.51, 6);
    expect(data.lng).toBeCloseTo(13.39, 6);
    // the primary term is added to the terms
    expect(data.terms).toEqual({ connect: [{ id: 111 }, { id: 102 }] });
    expect(data.primaryTerms).toEqual({ connect: [{ id: 102 }] });
    expect(data.address).toEqual({
      co: "",
      street1: "Unter den Linden",
      street2: "",
      houseNumber: "7",
      postCode: "10117",
      city: "Berlin",
    });
    expect(data.contactInfo).toEqual({
      email1: "info@example.org",
      email2: "",
      phone1: "+49 30 1",
      phone2: "",
    });
    expect(data.socialMedia).toEqual({
      facebook: "",
      twitter: "",
      instagram: "",
      youtube: "",
      website: "https://example.org",
    });
    expect(data.title).toEqual({ de: "Neuer Ort", en: "New place" });
    expect(data.slug).toEqual({ de: "neuer-ort", en: "new-place" });
  });

  it("a 'Slug is not unique' error is shown at the slug field (L-UI3)", async () => {
    const r = renderCreate({
      errors: [{ message: "Slug is not unique in [de]" }],
    });
    await fillRequired();

    await saveDraft().click();
    await expect.poll(() => r.apollo.callsOf("locationCreate").length).toBe(1);

    await expect.element(textbox("Slug (de)")).toBeInvalid();
    await expect
      .element(textbox("Slug (de)"))
      .toHaveAccessibleDescription(/not unique/);
    await expect.element(page.getByText(WRITE_ERROR)).not.toBeInTheDocument();
    expect(r.history.location.pathname).toBe("/locations/create");
  });

  it("any other error shows the write-error message and stays on the page (L-UI4)", async () => {
    const r = renderCreate({ errors: [{ message: "Internal server error" }] });
    await fillRequired();

    await saveDraft().click();
    await expect.element(page.getByText(WRITE_ERROR)).toBeVisible();
    await expect.element(textbox("Slug (de)")).not.toBeInvalid();
    expect(r.history.location.pathname).toBe("/locations/create");
  });

  it("success shows the saved toast and navigates to /locations/update/<id> (L-UI5)", async () => {
    const r = renderCreate();
    await fillRequired();

    const toastsBefore = savedToasts();
    await saveDraft().click();
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/locations/update/99");
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBe(1);
  });
});
