/**
 * Round two, admin SPA: event date rows (modules/Events/forms/ModuleForm.tsx).
 * Covers what the round-one dates tests (../events/dates.browser.test.tsx) leave out:
 * the row's Date values being changed in place, the missing "add date" action for an
 * event without dates, and cloning a row across a daylight-saving change.
 * Times are Europe/Berlin.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  FormProvider,
  useForm,
  type FieldValues,
  type UseFormReturn,
} from "react-hook-form";
import { EventsUpdate } from "~/modules/Events/Update";
import { ModuleEventCreateSchema, ModuleForm } from "~/modules/Events/forms";
import type { GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  BUG_ASSERT,
  eventFixture,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";
import { present } from "../../support/narrow";

const okUpdate = (vars: GqlVariables) => ({
  data: { eventUpdate: { id: vars.id } },
});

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
const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });

/**
 * The events form inside a test-owned react-hook-form instance, so the test can read the
 * form's values between user actions (the screens only expose them on submit).
 */
const renderFormWithRow = (row: { date: Date; begin: Date; end: Date }) => {
  const form: { current?: UseFormReturn<FieldValues> } = {};
  const Harness = () => {
    const methods = useForm<FieldValues>({
      defaultValues: { dates: [{ id: 1, ...row }] },
    });
    form.current = methods;
    return (
      <FormProvider {...methods}>
        <ModuleForm
          action="create"
          data={{}}
          validationSchema={ModuleEventCreateSchema}
        />
      </FormProvider>
    );
  };
  renderWithProviders(<Harness />);
  return form;
};

describe("Event date rows", () => {
  afterEach(() => vi.useRealTimers());

  it("changing the begin time leaves the row's date value untouched", async () => {
    // 2030-05-01, 10:00–18:00 Berlin (CEST)
    const form = renderFormWithRow({
      date: new Date("2030-04-30T22:00:00.000Z"),
      begin: new Date("2030-05-01T08:00:00.000Z"),
      end: new Date("2030-05-01T16:00:00.000Z"),
    });
    await expect.element(beginInputs()).toHaveValue("10:00");
    expect(form.current?.getValues("dates.0.date").toISOString()).toBe(
      "2030-04-30T22:00:00.000Z"
    );

    await userEvent.fill(beginInputs(), "11:30");
    await expect.element(beginInputs()).toHaveValue("11:30");
    expect(form.current?.getValues("dates.0.begin").toISOString()).toBe(
      "2030-05-01T09:30:00.000Z"
    );

    // the begin change must produce a new begin value, not move the row's day value to 11:30
    expect(form.current?.getValues("dates.0.date").toISOString()).toBe(
      "2030-04-30T22:00:00.000Z"
    );
  });

  it("an event without dates offers an action to add a date", async () => {
    renderUpdate(eventFixture({ dates: [] }));
    await expect.element(titleDe()).toHaveValue("Jazzabend");
    await expect
      .element(page.getByRole("heading", { name: "Event date(s)" }))
      .toBeVisible();
    await expect.element(dateInputs()).not.toBeInTheDocument();

    await expect
      .element(page.getByRole("button", { name: /add.*date/i }), BUG_ASSERT)
      .toBeVisible();
  });

  it("the add-date action puts a row of today, 10:00 to 18:00, into the form and the save sends it", async () => {
    // only the clock stands still: the timers of the app keep running
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-06-15T09:00:00Z"));
    const r = renderUpdate(eventFixture({ dates: [] }));
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    const addDate = page.getByRole("button", { name: /add.*date/i });
    await expect.element(addDate).toBeVisible();
    await addDate.click();
    await expect.element(beginInputs()).toHaveValue("10:00");
    await expect.element(endInputs()).toHaveValue("18:00");
    // the only row of the list cannot be removed, the action to add one is gone
    await expect
      .element(page.getByRole("button", { name: /add.*date/i }))
      .not.toBeInTheDocument();

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    const sent = present(
      r.apollo.lastCall("eventUpdate"),
      "the eventUpdate call"
    ).variables.data.dates;
    expect(sent).toHaveLength(1);
    const wall = (iso: string) => {
      const d = new Date(iso);
      return `${d.getHours()}:${d.getMinutes()}`;
    };
    expect([
      wall(sent[0].date),
      wall(sent[0].begin),
      wall(sent[0].end),
    ]).toEqual(["0:0", "10:0", "18:0"]);
    expect(new Date(sent[0].begin).toDateString()).toBe(
      new Date(2030, 5, 15).toDateString()
    );
  });

  it.each([
    {
      clock: "spring",
      // Saturday 2030-03-30, 10:00–18:00 CET; clocks go forward on Sunday 2030-03-31
      dates: {
        id: 101,
        date: "2030-03-29T23:00:00.000Z",
        begin: "2030-03-30T09:00:00.000Z",
        end: "2030-03-30T17:00:00.000Z",
      },
      clonedDay: "31/03/30",
      // Sunday 2030-03-31 00:00 CET (before the 02:00 change); 10:00 / 18:00 CEST
      sent: {
        date: "2030-03-30T23:00:00.000Z",
        begin: "2030-03-31T08:00:00.000Z",
        end: "2030-03-31T16:00:00.000Z",
      },
    },
    {
      clock: "autumn",
      // Saturday 2030-10-26, 10:00–18:00 CEST; clocks go back on Sunday 2030-10-27
      dates: {
        id: 101,
        date: "2030-10-25T22:00:00.000Z",
        begin: "2030-10-26T08:00:00.000Z",
        end: "2030-10-26T16:00:00.000Z",
      },
      clonedDay: "27/10/30",
      // Sunday 2030-10-27 00:00 CEST is 2030-10-26T22:00Z; 10:00 / 18:00 CET
      sent: {
        date: "2030-10-26T22:00:00.000Z",
        begin: "2030-10-27T09:00:00.000Z",
        end: "2030-10-27T17:00:00.000Z",
      },
    },
  ])(
    "cloning a row across the $clock clock change keeps the begin and end times",
    async ({ dates, clonedDay, sent }) => {
      const r = renderUpdate(eventFixture({ dates: [dates] }));
      await expect.element(beginInputs()).toHaveValue("10:00");

      await page
        .getByRole("button", { name: "Clone current line", exact: true })
        .click();
      await expect.element(dateInputs().nth(1)).toHaveValue(clonedDay);

      await expect
        .element(beginInputs().nth(1), BUG_ASSERT)
        .toHaveValue("10:00");
      await expect.element(endInputs().nth(1), BUG_ASSERT).toHaveValue("18:00");

      await page.getByRole("button", { name: "Update" }).click();
      await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
      expect(r.apollo.lastCall("eventUpdate")?.variables.data.dates[1]).toEqual(
        sent
      );
    }
  );

  it("editing only the End time of an overnight row keeps the end on the following day", async () => {
    // Wednesday 2030-05-01 22:00 to Thursday 02:00 CEST
    const r = renderUpdate(
      eventFixture({
        dates: [
          {
            id: 101,
            date: "2030-04-30T22:00:00.000Z",
            begin: "2030-05-01T20:00:00.000Z",
            end: "2030-05-02T00:00:00.000Z",
          },
        ],
      })
    );
    await expect.element(endInputs()).toHaveValue("02:00");

    await userEvent.fill(endInputs(), "03:00");
    await expect.element(endInputs()).toHaveValue("03:00");
    await page.getByRole("button", { name: "Update" }).click();

    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.dates[0].end).toBe(
      "2030-05-02T01:00:00.000Z"
    );
  });

  it("cloning a row on an ordinary day keeps the begin and end times (control)", async () => {
    renderUpdate();
    await expect.element(beginInputs()).toHaveValue("10:00");

    await page
      .getByRole("button", { name: "Clone current line", exact: true })
      .click();
    await expect.element(dateInputs().nth(1)).toHaveValue("02/05/30");
    await expect.element(beginInputs().nth(1)).toHaveValue("10:00");
    await expect.element(endInputs().nth(1)).toHaveValue("18:00");
  });
});
