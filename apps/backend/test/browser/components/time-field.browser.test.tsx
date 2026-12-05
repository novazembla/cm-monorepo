/**
 * components/forms/TimeField.tsx typed key by key, as a user types into the Begin field of an
 * event's date row (Events Update). The field keeps its "HH:MM" mask: each digit replaces the
 * character at the cursor and the cursor skips the colon. Times are Europe/Berlin (CEST in May).
 *
 * Already pinned by `events/dates.browser.test.tsx` (UI-c14): a time filled in one go is saved as
 * the same Berlin wall-clock time.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EventsUpdate } from "~/modules/Events/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  eventFixture,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";
import { button } from "./helpers";

describe("TimeField", () => {
  it("typing 1430 key by key from the start of Begin gives 14:30, and begin is saved at 14:30 (AG-CM9)", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      handlers: {
        event: updateQueryResult(eventFixture()),
        eventUpdate: (v) => ({ data: { eventUpdate: { id: v.id } } }),
      },
    });
    const begin = page.getByRole("textbox", { name: "Begin", exact: true });
    await expect.element(begin).toHaveValue("10:00");

    const input = begin.element() as HTMLInputElement;
    input.focus();
    input.setSelectionRange(0, 0);
    await userEvent.keyboard("1430");

    await expect.element(begin).toHaveValue("14:30");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
    const [row] = present(
      r.apollo.lastCall("eventUpdate"),
      "the eventUpdate call"
    ).variables.data.dates;
    expect(row.id).toBe(101);
    expect(row.begin).toBe("2030-05-01T12:30:00.000Z"); // 14:30 CEST
    expect(row.end).toBe("2030-05-01T16:00:00.000Z"); // unchanged 18:00 CEST
  });
});
