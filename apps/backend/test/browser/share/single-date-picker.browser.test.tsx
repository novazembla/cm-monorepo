/**
 * The calendar of the shared date field (src/components/forms/SingleDatePicker.tsx) without a day:
 * it opens on the current month and shows the year, also when the allowed days are limited.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { SingleDatePicker } from "~/components/forms/SingleDatePicker";
import { renderWithProviders } from "../../support/render";

describe("Date field without a day", () => {
  it("opens the calendar on the current month and year, with the allowed days limited", async () => {
    const today = new Date();
    const last = new Date(Date.now() + 90 * 86_400_000);
    renderWithProviders(
      <SingleDatePicker
        value={undefined}
        onChange={() => undefined}
        label="Day"
        min={today}
        max={last}
      />,
      { user: "editor", handlers: {} }
    );

    await page.getByRole("textbox", { name: "Day", exact: true }).click();

    await expect
      .element(
        page.getByText(
          today.toLocaleString("en-GB", { month: "long", year: "numeric" }),
          { exact: true }
        )
      )
      .toBeVisible();
  });
});
