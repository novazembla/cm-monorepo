/**
 * Tours feasibility smoke: reordering tour stops by keyboard (@hello-pangea/dnd).
 * Technique: focus the stop's drag handle (`[data-rfd-drag-handle-draggable-id="stop-<id>"]`),
 * press Space (lift), ArrowDown (move one place), Space (drop); wait between the keys on the
 * library's aria-live announcement, never on time. `TourStopListing` then calls `onSortUpdate`
 * with the new order; inside the Update screen that sends `tourReorderTourStops`.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ToursUpdate } from "~/modules/Tours/Update";
import { TourStopListing } from "~/modules/Tours/forms/TourStopListing";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  tourHandlers,
  tourStopItem,
  tourUpdateRoute,
} from "../../support/data";

const handle = (stopId: number) =>
  document.querySelector<HTMLElement>(
    `[data-rfd-drag-handle-draggable-id="stop-${stopId}"]`
  );
/** @hello-pangea/dnd's screen-reader announcement (aria-live region). */
const announcement = () =>
  document.querySelector("[id^='rfd-announcement']")?.textContent ?? "";

/** Move the stop one place down with the keyboard: Space, ArrowDown, Space. */
async function moveDownByKeyboard(stopId: number) {
  await expect.poll(() => !!handle(stopId)).toBe(true);
  present(handle(stopId), "the drag handle of the stop").focus();
  await userEvent.keyboard(" ");
  await expect.poll(announcement).toMatch(/lifted/i);
  await userEvent.keyboard("{ArrowDown}");
  await expect.poll(announcement).toMatch(/moved/i);
  await userEvent.keyboard(" ");
  await expect.poll(announcement).toMatch(/dropped/i);
}

describe("Tours harness smoke: tour stop reorder by keyboard", () => {
  it("TourStopListing alone: Space, ArrowDown, Space calls onSortUpdate with the new order", async () => {
    const onSortUpdate = vi.fn();
    const onStopDelete = vi.fn();
    renderWithProviders(
      <TourStopListing
        tourStops={[
          tourStopItem(51, 1),
          tourStopItem(52, 2),
          tourStopItem(53, 3),
        ]}
        onSortUpdate={onSortUpdate}
        onStopDelete={onStopDelete}
      />,
      tourUpdateRoute()
    );
    await expect.element(page.getByText("Stop 1")).toBeVisible();

    await moveDownByKeyboard(51);

    await expect.poll(() => onSortUpdate.mock.calls.length).toBe(1);
    expect(
      onSortUpdate.mock.calls[0][0].map(
        (s: { tourStopId: number }) => s.tourStopId
      )
    ).toEqual([52, 51, 53]);
    expect(onStopDelete).not.toHaveBeenCalled();
  });

  it("inside the Update screen the keyboard reorder sends tourReorderTourStops with numbers 1..n", async () => {
    mockWindowFetch();
    const handlers = tourHandlers();
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers,
    });
    await expect.element(page.getByText("Stop 3")).toBeVisible();

    await moveDownByKeyboard(51);

    await expect
      .poll(() => r.apollo.callsOf("tourReorderTourStops").length)
      .toBe(1);
    expect(
      present(
        r.apollo.lastCall("tourReorderTourStops"),
        "the tourReorderTourStops call"
      ).variables
    ).toEqual({
      id: 31,
      data: [
        { id: 52, number: 1 },
        { id: 51, number: 2 },
        { id: 53, number: 3 },
      ],
    });
  });
});
