/**
 * The latitude and longitude rule of the Locations form and of the Settings map centre: an empty
 * value says that the field is required, 0 is a valid coordinate, a value out of range names the
 * range. One row per case and screen.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { locationCreateLoaded, renderLocationCreate } from "./screens";
import { renderSettings } from "../form-messages-other/screens";
import { spin, textbox } from "./helpers";

const REQUIRED = "This field is a required field";
type Coordinate = "Latitude" | "Longitude";

type Row = {
  title: string;
  screen: "locations-create" | "settings";
  /** text typed into the field; "" clears it */
  fill: Partial<Record<Coordinate, string>>;
  field: Coordinate;
  /** the message at `field`, or "valid" for a coordinate that is accepted */
  expected: string;
  /** a second field that must show a message too */
  also?: { field: Coordinate; expected: string };
};

const ROWS: Row[] = [
  {
    title:
      "Locations Create: an empty longitude says that the field is required, like an empty latitude",
    screen: "locations-create",
    fill: {},
    field: "Longitude",
    expected: REQUIRED,
    also: { field: "Latitude", expected: REQUIRED },
  },
  {
    title: "Locations Create: a latitude of 0 is accepted",
    screen: "locations-create",
    fill: { Latitude: "0", Longitude: "13.39" },
    field: "Latitude",
    expected: "valid",
  },
  {
    title: "Locations Create: a longitude of 0 is accepted",
    screen: "locations-create",
    fill: { Latitude: "52.51", Longitude: "0" },
    field: "Longitude",
    expected: "valid",
  },
  {
    title:
      "Locations Create: a latitude out of range says that latitudes lie between -90 and 90",
    screen: "locations-create",
    fill: { Latitude: "95", Longitude: "13.39" },
    field: "Latitude",
    expected: "Latitudes are numbers between -90.00 and 90.00",
  },
  {
    title:
      "Settings: an emptied latitude shows the required message, not a raw type name",
    screen: "settings",
    fill: { Latitude: "" },
    field: "Latitude",
    expected: REQUIRED,
  },
  {
    title:
      "Settings: an emptied longitude shows the required message, not a raw type name",
    screen: "settings",
    fill: { Longitude: "" },
    field: "Longitude",
    expected: REQUIRED,
  },
  {
    title: "Settings: a longitude of 0 is accepted",
    screen: "settings",
    fill: { Longitude: "0" },
    field: "Longitude",
    expected: "valid",
  },
];

describe("latitude and longitude rule", () => {
  it.each(ROWS)("$title", async (row) => {
    const settings = row.screen === "settings";
    const r = settings ? renderSettings() : renderLocationCreate();
    if (settings) await expect.element(spin("Latitude")).toBeVisible();
    else await locationCreateLoaded();
    for (const [name, text] of Object.entries(row.fill)) {
      const input = spin(name as Coordinate);
      if (text === "") await userEvent.clear(input);
      else await userEvent.fill(input, text);
    }

    await (settings
      ? page.elementLocator(
          document.querySelector('form button[type="submit"]') as HTMLElement
        )
      : page.getByRole("button", { name: "Save draft" })
    ).click();

    if (row.expected === "valid") {
      if (settings) {
        await expect
          .poll(() => r.apollo.callsOf("settingsUpdate").length)
          .toBe(1);
        // the coordinate that was typed is the one sent
        const key = row.field === "Latitude" ? "lat" : "lng";
        const sent = JSON.stringify(
          r.apollo.callsOf("settingsUpdate")[0].variables
        );
        expect(sent).toMatch(
          new RegExp(`${key}\\W+${Number(row.fill[row.field])}\\b`)
        );
      } else await expect.element(textbox("Title (de)")).toBeInvalid();
      await expect.element(spin(row.field)).not.toBeInvalid();
      return;
    }
    await expect.element(spin(row.field)).toBeInvalid();
    await expect
      .element(spin(row.field))
      .toHaveAccessibleDescription(row.expected);
    if (row.also)
      await expect
        .element(spin(row.also.field))
        .toHaveAccessibleDescription(row.also.expected);
    if (settings) expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });
});
