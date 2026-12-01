/**
 * Duplicate an event from the Events list. Editor, English UI.
 *
 * The list is opened inside the SPA after login (see helpers.ts for the navigation rule).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { PublishStatus } from "../../../packages/api/test/support/factories";
import { eventRow, openEventsList } from "./helpers";

test.describe("Events duplicate @events", () => {
  test.beforeEach(async () => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Jazzabend", status: PublishStatus.PUBLISHED });
  });

  test("an editor duplicates an event: the copy's edit form opens, the list shows both", async ({
    page,
  }) => {
    await loginAs(page, "editor");
    await openEventsList(page, 1);

    await eventRow(page, "Jazzabend")
      .getByRole("button", { name: "Duplicate event" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Duplicate „Jazzabend“?")).toBeVisible();
    await dialog.getByRole("button", { name: "Yes", exact: true }).click();

    await expect(page).toHaveURL(/\/events\/update\/\d+$/);
    await expect(page.getByRole("textbox", { name: "Title (de)" })).toHaveValue(
      "Jazzabend - Duplikat"
    );
    await expect(page.getByText("Event duplicated").first()).toBeVisible();

    await openEventsList(page, 2);
    await expect(eventRow(page, "Jazzabend - Copy")).toBeVisible();
    await expect(
      eventRow(page, "Jazzabend").filter({ hasNotText: "Copy" })
    ).toBeVisible();
  });
});
