/**
 * Small shared pieces for the shared-component browser tests (not a test file: the browser
 * project collects only *.browser.test.tsx). Fixtures and Apollo handlers live in
 * ../../support/data.ts.
 */
import { expect } from "vitest";
import { page, userEvent } from "vitest/browser";
import { present } from "../../support/narrow";

export {
  BUG_ASSERT,
  savedToasts,
  savedToastsAddedSince,
} from "../events/fixtures";

/** The general write error (`general.writeerror.desc`) the admin screens show for a failed save. */
export const WRITE_ERROR =
  "Something went wrong and the needed information could not be processed";
/** The general read error (`general.readerror.desc`) of `ModulePage`. */
export const READ_ERROR =
  "Something went wrong and the needed information could not be loaded";

/** A GraphQL answer with an error and no data, as the API sends it for a failed operation. */
export const gqlError = (message = "Internal server error") => ({
  errors: [{ message }],
  data: null,
});

/** FormNavigationBlock arms `window.onbeforeunload` from the same flag as the in-app prompt. */
export const leaveGuardArmed = () =>
  typeof window.onbeforeunload === "function";

/** Buttons and text boxes by their exact accessible name. */
export const button = (name: string) =>
  page.getByRole("button", { name, exact: true });
export const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });

/**
 * The sticky sub-navigation expects the app header above it; reserving that space keeps it from
 * covering the list's filter bar and pager. Returns the undo.
 */
export const reserveHeaderSpace = () => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
};

/* ------------------------------------------------------------ tour stop reorder ---- */

const dragHandle = (stopId: number) =>
  document.querySelector<HTMLElement>(
    `[data-rfd-drag-handle-draggable-id="stop-${stopId}"]`
  );
/** @hello-pangea/dnd's screen-reader announcement (aria-live region). */
const announcement = () =>
  document.querySelector("[id^='rfd-announcement']")?.textContent ?? "";

/** The tour stop ids in the order the listing shows them. */
export const shownStopOrder = () =>
  [...document.querySelectorAll<HTMLElement>("[data-rfd-draggable-id]")].map(
    (el) =>
      Number(el.getAttribute("data-rfd-draggable-id")?.replace("stop-", ""))
  );

/**
 * Keyboard drag of a stop: Space (lift), `moves` × ArrowDown, Space (drop). Each step waits for the
 * library's announcement, never for time. `moves = 0` drops the stop where it was lifted.
 */
export async function keyboardDrag(stopId: number, moves: number) {
  await expect.poll(() => !!dragHandle(stopId)).toBe(true);
  present(dragHandle(stopId), "the drag handle of the stop").focus();
  await userEvent.keyboard(" ");
  await expect.poll(announcement).toMatch(/lifted/i);
  for (let i = 0; i < moves; i++) {
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(announcement).toMatch(/moved/i);
  }
  await userEvent.keyboard(" ");
  // the announcement reads "lifted" or "moved" until this drop replaces it
  await expect.poll(announcement).toMatch(/dropped/i);
}
