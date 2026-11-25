/**
 * Reordering tour stops on the Tours Update screen: components/ui/SortableList.tsx
 * (@hello-pangea/dnd, driven by keyboard) and the screen's `onSortUpdate`, which sends
 * `tourReorderTourStops`.
 *
 * Already pinned by `smoke/tours-reorder.browser.test.tsx`: a keyboard move sends
 * `tourReorderTourStops` with the numbers 1..n.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ToursUpdate } from "~/modules/Tours/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import { tourHandlers, tourUpdateRoute } from "../../support/data";
import {
  BUG_ASSERT,
  WRITE_ERROR,
  gqlError,
  keyboardDrag,
  shownStopOrder,
} from "./helpers";

const renderUpdate = (handlers = tourHandlers()) => {
  mockWindowFetch();
  return renderWithProviders(<ToursUpdate />, {
    ...tourUpdateRoute(),
    handlers,
  });
};

describe("Tours Update: tour stop reorder", () => {
  it("a stop dropped where it was lifted sends nothing; a real move afterwards sends one reorder (AG-CM6)", async () => {
    const r = renderUpdate();
    await expect.element(page.getByText("Stop 3")).toBeVisible();
    expect(shownStopOrder()).toEqual([51, 52, 53]);

    await keyboardDrag(51, 0);
    expect(r.apollo.callsOf("tourReorderTourStops")).toHaveLength(0);
    expect(shownStopOrder()).toEqual([51, 52, 53]);

    await keyboardDrag(51, 1);
    await expect
      .poll(() => r.apollo.callsOf("tourReorderTourStops").length)
      .toBe(1);
    expect(r.apollo.lastCall("tourReorderTourStops")?.variables.data).toEqual([
      { id: 52, number: 1 },
      { id: 51, number: 2 },
      { id: 53, number: 3 },
    ]);
  });

  it("[BUG] KB-12102 a failed tour stop reorder shows an error and restores the previous order (AG-CM5)", async () => {
    const r = renderUpdate({
      ...tourHandlers(),
      tourReorderTourStops: gqlError(),
    });
    await expect.element(page.getByText("Stop 3")).toBeVisible();
    expect(shownStopOrder()).toEqual([51, 52, 53]);

    await keyboardDrag(51, 1);
    await expect
      .poll(() => r.apollo.callsOf("tourReorderTourStops").length)
      .toBe(1);

    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }), BUG_ASSERT)
      .toBeVisible();
    await expect.poll(shownStopOrder, BUG_ASSERT).toEqual([51, 52, 53]);
  });
});
