/**
 * WP6 browser: event dates table on the Update screen (forms/ModuleForm.tsx, docs 04 §4.6).
 * Test plan Appendix F: UI-c12, UI-c13, UI-c14, UI-c15. Times are Europe/Berlin (CEST in May).
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EventsUpdate } from "~/modules/Events/Update";
import type { GqlVariables } from "../../support/apollo";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  BUG_ASSERT,
  eventFixture,
  updateQueryResult,
  updateRoute,
} from "./fixtures";

const okUpdate = (vars: GqlVariables) => ({
  data: { eventUpdate: { id: vars.id } },
});

// saving a published event fires 8 cache-warming fetches; keep them off the network
const renderUpdate = (event = eventFixture()) => {
  mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    handlers: { event: updateQueryResult(event), eventUpdate: okUpdate },
  });
};

const dateInputs = () =>
  page.getByRole("textbox", { name: "Date", exact: true });
const beginInputs = () =>
  page.getByRole("textbox", { name: "Begin", exact: true });
const endInputs = () => page.getByRole("textbox", { name: "End", exact: true });
const removeButtons = () =>
  page.getByRole("button", { name: "Remove", exact: true });
const cloneButtons = () =>
  page.getByRole("button", { name: "Clone current line", exact: true });

const twoDates = () =>
  eventFixture({
    dates: [
      {
        id: 101,
        date: "2030-04-30T22:00:00.000Z",
        begin: "2030-05-01T08:00:00.000Z",
        end: "2030-05-01T16:00:00.000Z",
      },
      {
        id: 102,
        date: "2030-05-02T22:00:00.000Z",
        begin: "2030-05-03T17:00:00.000Z",
        end: "2030-05-03T20:30:00.000Z",
      },
    ],
  });

describe("Events dates table", () => {
  it("UI-c12 cloning a row inserts the next day with the same times", async () => {
    const r = renderUpdate();
    await expect.element(beginInputs()).toHaveValue("10:00");

    await cloneButtons().click();
    await expect.element(dateInputs().nth(1)).toHaveValue("02/05/30");
    await expect.element(beginInputs().nth(1)).toHaveValue("10:00");
    await expect.element(endInputs().nth(1)).toHaveValue("18:00");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.dates).toEqual([
      {
        id: 101,
        date: "2030-04-30T22:00:00.000Z",
        begin: "2030-05-01T08:00:00.000Z",
        end: "2030-05-01T16:00:00.000Z",
      },
      {
        date: "2030-05-01T22:00:00.000Z",
        begin: "2030-05-02T08:00:00.000Z",
        end: "2030-05-02T16:00:00.000Z",
      },
    ]);
  });

  it("UI-c13 Remove is disabled with one row and removes the row otherwise", async () => {
    const one = renderUpdate();
    await expect.element(beginInputs()).toHaveValue("10:00");
    await expect.element(removeButtons()).toBeDisabled();
    one.unmount();

    const r = renderUpdate(twoDates());
    await expect.element(beginInputs().nth(1)).toHaveValue("19:00");
    await expect.element(removeButtons().nth(0)).toBeEnabled();

    await removeButtons().nth(0).click();
    await expect.element(beginInputs()).toHaveValue("19:00");
    await expect.element(endInputs()).toHaveValue("22:30");
    await expect.element(removeButtons()).toBeDisabled();

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.dates).toEqual([
      {
        id: 102,
        date: "2030-05-02T22:00:00.000Z",
        begin: "2030-05-03T17:00:00.000Z",
        end: "2030-05-03T20:30:00.000Z",
      },
    ]);
  });

  it("UI-c14 edited Begin/End times are submitted as the same Berlin wall-clock times", async () => {
    const r = renderUpdate();
    await expect.element(beginInputs()).toHaveValue("10:00");

    await userEvent.fill(beginInputs(), "11:30");
    await userEvent.fill(endInputs(), "20:15");
    await expect.element(beginInputs()).toHaveValue("11:30");
    await expect.element(endInputs()).toHaveValue("20:15");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    const [row] = present(
      r.apollo.lastCall("eventUpdate"),
      "the eventUpdate call"
    ).variables.data.dates;
    expect(row.id).toBe(101);
    expect(row.begin).toBe("2030-05-01T09:30:00.000Z"); // 11:30 CEST
    expect(row.end).toBe("2030-05-01T18:15:00.000Z"); // 20:15 CEST
  });

  it("an end time before the begin time is rejected with a validation error and no mutation", async () => {
    const r = renderUpdate();
    await expect.element(beginInputs()).toHaveValue("10:00");

    await userEvent.fill(beginInputs(), "20:00");
    await expect.element(beginInputs()).toHaveValue("20:00");
    await expect.element(endInputs()).toHaveValue("18:00");
    await page.getByRole("button", { name: "Update" }).click();

    await expect.element(endInputs(), BUG_ASSERT).toBeInvalid();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });
});
