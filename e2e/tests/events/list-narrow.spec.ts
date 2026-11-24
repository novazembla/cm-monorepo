/**
 * Events list on a narrow screen: the action column floats at the right edge while the
 * table scrolls sideways. Own file because of the viewport. Editor, English UI, eventsList35.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { eventsList35 } from "../../support/scenarios";
import { eventRow, openEventsList } from "./helpers";

test.use({ viewport: { width: 600, height: 900 } });

test.describe("Events list on a narrow screen @events", () => {
  test.beforeEach(async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginAs(page, "editor");
  });

  test("AD-L1 the action buttons stay in view and clickable while the table scrolls sideways", async ({
    page,
  }) => {
    // below 55rem the sidebar is a drawer behind the menu button
    await page.getByRole("button", { name: "Open menu" }).click();
    await openEventsList(page, 35);
    // the drawer is closed again, so it cannot cover the list in the hit tests below
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    // the scroll container is the parent of the table
    const scroller = page.getByRole("table").locator("xpath=..");
    await expect(scroller).toHaveCSS("overflow-x", "auto");
    await expect
      .poll(() => scroller.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeGreaterThan(0);

    const row = eventRow(page, "Listevent 35");
    const edit = row.getByRole("link", { name: "Edit event" });
    const remove = row.getByRole("button", { name: "Delete event" });
    const firstCell = row.getByRole("cell").first();

    await row.scrollIntoViewIfNeeded();
    const startX = (await firstCell.boundingBox())?.x;
    expect(startX).toBeDefined();

    const overflow = await scroller.evaluate(
      (el) => el.scrollWidth - el.clientWidth
    );
    for (const left of [0, Math.floor(overflow / 2), overflow]) {
      await scroller.evaluate((el, x) => {
        el.scrollLeft = x;
      }, left);
      await expect
        .poll(() => scroller.evaluate((el) => Math.round(el.scrollLeft)))
        .toBeGreaterThanOrEqual(left - 1);
      const box = await scroller.boundingBox();
      expect(box).not.toBeNull();
      for (const control of [edit, remove]) {
        const b = await control.boundingBox();
        expect(b).not.toBeNull();
        if (!box || !b) continue;
        expect(b.x).toBeGreaterThanOrEqual(box.x);
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
        // nothing from the scrolled cells covers the control
        const onTop = await control.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(
            r.x + r.width / 2,
            r.y + r.height / 2
          );
          return hit !== null && (hit === el || el.contains(hit));
        });
        expect(onTop).toBe(true);
      }
    }

    // the rows really scrolled
    const endX = (await firstCell.boundingBox())?.x;
    expect(endX).toBeDefined();
    expect((startX ?? 0) - (endX ?? 0)).toBeGreaterThan(0);

    await edit.click();
    await expect(page).toHaveURL(/\/events\/update\/\d+$/);
  });
});
