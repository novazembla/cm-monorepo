/**
 * Round two, admin SPA: event date rows (modules/Events/forms/ModuleForm.tsx).
 * Covers what the round-one dates tests (../events/dates.browser.test.tsx) leave out:
 * the row's Date values being changed in place, the missing "add date" action for an
 * event without dates, and cloning a row across a daylight-saving change.
 * Times are Europe/Berlin.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import i18n from "i18next";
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
const nextDayNote = () => page.getByText(/^\((on|am) \d\d[/.]\d\d[/.]\d{4}\)$/);
const MESSAGE = "The end must not be before the begin";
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

  it("editing only the End time of an overnight row puts the end on the following day when it is earlier than the begin (and before 06:00)", async () => {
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

  it("an End time at or after the begin on a row that was overnight moves the end back to the row's day", async () => {
    // Wednesday 2030-05-01 22:00 to Thursday 02:00 CEST; the End typed as 23:30 is the same evening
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

    await userEvent.fill(endInputs(), "23:30");
    await expect.element(endInputs()).toHaveValue("23:30");
    await expect.element(nextDayNote()).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Update" }).click();

    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.dates[0].end).toBe(
      "2030-05-01T21:30:00.000Z"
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

// Berlin in February is CET (UTC+1): 2027-02-06 00:00 is 2027-02-05T23:00Z
const FEB_6 = "2027-02-05T23:00:00.000Z";

const rowOn = (begin: string, end: string, date = FEB_6) => ({
  id: 101,
  date,
  begin,
  end,
});

const sentEnd = (r: ReturnType<typeof renderUpdate>) =>
  present(r.apollo.lastCall("eventUpdate"), "the eventUpdate call").variables
    .data.dates[0].end;

describe("Event date rows: the End time decides the end's day", () => {
  it("a loaded row whose stored end is on the next day but whose End time is before the begin is refused at End and nothing is sent", async () => {
    // 06/02/27 15:00 to 07/02/27 14:00: the form shows 15:00 and 14:00
    const r = renderUpdate(
      eventFixture({
        dates: [rowOn("2027-02-06T14:00:00.000Z", "2027-02-07T13:00:00.000Z")],
      })
    );
    await expect.element(endInputs()).toHaveValue("14:00");
    await page.getByRole("button", { name: "Update" }).click();

    await expect.element(page.getByText(MESSAGE)).toBeVisible();
    await expect.element(endInputs()).toBeInvalid();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });

  it("the same row with its End typed again is refused too", async () => {
    const r = renderUpdate(
      eventFixture({
        dates: [rowOn("2027-02-06T14:00:00.000Z", "2027-02-07T13:00:00.000Z")],
      })
    );
    await expect.element(endInputs()).toHaveValue("14:00");
    await userEvent.fill(endInputs(), "14:00");
    await page.getByRole("button", { name: "Update" }).click();

    await expect.element(page.getByText(MESSAGE)).toBeVisible();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });

  it("a stored end of 00:00 on the row's own day after a 19:30 begin is shown with the next day and saved on it", async () => {
    // how the berlin.de import stored an event without an end time
    const r = renderUpdate(
      eventFixture({
        dates: [rowOn("2027-02-06T18:30:00.000Z", FEB_6)],
      })
    );
    await expect.element(beginInputs()).toHaveValue("19:30");
    await expect.element(endInputs()).toHaveValue("00:00");
    await expect.element(nextDayNote()).toHaveTextContent("(on 07/02/2027)");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    // 07/02/27 00:00 CET
    expect(sentEnd(r)).toBe("2027-02-06T23:00:00.000Z");
  });

  it("a typed End of 21:30 after a stored 00:00 stays in the form after the save, even when the cached event is emitted again", async () => {
    mockWindowFetch();
    const stored = eventFixture({
      __typename: "Event",
      dates: [rowOn("2027-02-06T18:30:00.000Z", FEB_6)],
    });
    const r = renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "editor",
      handlers: {
        event: updateQueryResult(stored),
        // the API answers without the dates and with a changed field (here: the cleaned-up title)
        eventUpdate: (vars) => ({
          data: {
            eventUpdate: {
              __typename: "Event",
              id: vars.id,
              ownerId: stored.ownerId,
              title: { de: "Jazzabend!", en: "Jazz night" },
              slug: stored.slug,
              status: stored.status,
              description: stored.description,
              socialMedia: stored.socialMedia,
              lastSavedByShareLink: false,
              updatedAt: stored.updatedAt,
            },
          },
        }),
      },
    });
    await expect.element(endInputs()).toHaveValue("00:00");

    await userEvent.fill(endInputs(), "21:30");
    await expect.element(endInputs()).toHaveValue("21:30");
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    // 06/02/27 21:30 CET
    expect(sentEnd(r)).toBe("2027-02-06T20:30:00.000Z");

    // the saved answer changed the cached event, so the screen is given the event again
    await expect
      .poll(() => JSON.stringify(r.apollo.client.cache.extract()))
      .toContain("Jazzabend!");
    await expect.element(endInputs()).toHaveValue("21:30");

    // the second save sends the same end
    await userEvent.fill(beginInputs(), "19:30");
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(2);
    expect(sentEnd(r)).toBe("2027-02-06T20:30:00.000Z");
  });

  it("22:00 to 01:30 is an end on the next day with its date shown next to End, and it is sent on that day", async () => {
    const r = renderUpdate();
    await userEvent.fill(beginInputs(), "22:00");
    await userEvent.fill(endInputs(), "01:30");
    await expect.element(endInputs()).toHaveValue("01:30");

    await expect.element(nextDayNote()).toHaveTextContent("(on 02/05/2030)");
    await expect
      .element(endInputs())
      .toHaveAccessibleDescription("(on 02/05/2030)");
    await expect.element(endInputs()).not.toBeInvalid();

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    // 02/05/30 01:30 CEST
    expect(sentEnd(r)).toBe("2030-05-01T23:30:00.000Z");
  });

  it("16:00 to 13:30 is refused at End, with no note", async () => {
    const r = renderUpdate();
    await userEvent.fill(beginInputs(), "16:00");
    await userEvent.fill(endInputs(), "13:30");
    await expect.element(endInputs()).toHaveValue("13:30");
    await expect.element(nextDayNote()).not.toBeInTheDocument();

    await page.getByRole("button", { name: "Update" }).click();
    await expect.element(page.getByText(MESSAGE)).toBeVisible();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });

  it("an end equal to the begin is on the row's day and is saved", async () => {
    const r = renderUpdate();
    await userEvent.fill(endInputs(), "10:00");
    await expect.element(nextDayNote()).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    expect(sentEnd(r)).toBe("2030-05-01T08:00:00.000Z");
  });

  it("changing the Begin re-derives the end's day and the note", async () => {
    const r = renderUpdate();
    await userEvent.fill(beginInputs(), "22:00");
    await userEvent.fill(endInputs(), "01:30");
    await expect.element(nextDayNote()).toBeVisible();

    // 01:00 is before the End: the end falls back to the row's day
    await userEvent.fill(beginInputs(), "01:00");
    await expect.element(beginInputs()).toHaveValue("01:00");
    await expect.element(nextDayNote()).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();
    expect(sentEnd(r)).toBe("2030-04-30T23:30:00.000Z");
  });

  it("picking another day moves the note to the new day", async () => {
    renderUpdate();
    await userEvent.fill(beginInputs(), "22:00");
    await userEvent.fill(endInputs(), "01:30");
    await expect.element(nextDayNote()).toHaveTextContent("(on 02/05/2030)");

    await dateInputs().click();
    await page
      .getByRole("button", { name: "Choose Friday, 3 May 2030", exact: true })
      .click();
    await expect.element(dateInputs()).toHaveValue("03/05/30");
    await expect.element(nextDayNote()).toHaveTextContent("(on 04/05/2030)");
  });

  it("the note is written in German as (am dd.MM.yyyy)", async () => {
    await i18n.changeLanguage("de");
    renderUpdate();
    await userEvent.fill(
      page.getByRole("textbox", { name: "Beginn", exact: true }),
      "22:00"
    );
    await userEvent.fill(
      page.getByRole("textbox", { name: "Ende", exact: true }),
      "01:30"
    );
    await expect.element(nextDayNote()).toHaveTextContent("(am 02.05.2030)");
  });
});

describe("Event date rows: cloning shows no messages", () => {
  it("cloning a row shows no message on the new row or on others; the save still refuses the invalid row", async () => {
    const r = renderUpdate();
    await expect.element(beginInputs()).toHaveValue("10:00");
    // the row now has an end before its begin, which is only reported on a save
    await userEvent.fill(beginInputs(), "20:00");
    await expect.element(beginInputs()).toHaveValue("20:00");

    await page
      .getByRole("button", { name: "Clone current line", exact: true })
      .click();
    await expect.element(dateInputs().nth(1)).toHaveValue("02/05/30");
    expect(page.getByText(MESSAGE).elements()).toHaveLength(0);
    await expect.element(endInputs().nth(0)).not.toBeInvalid();
    await expect.element(endInputs().nth(1)).not.toBeInvalid();

    await page.getByRole("button", { name: "Update" }).click();
    await expect.element(page.getByText(MESSAGE).first()).toBeVisible();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });
});

describe("Event date rows: what a save leaves in the form", () => {
  it("a row added and saved carries the id of its stored date in the second save", async () => {
    mockWindowFetch();
    const stored = eventFixture({ __typename: "Event" });
    const r = renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "editor",
      handlers: {
        event: updateQueryResult(stored),
        // the API answers the saved dates; a new one gets the next id
        eventUpdate: (vars) => ({
          data: {
            eventUpdate: {
              __typename: "Event",
              id: vars.id,
              ownerId: stored.ownerId,
              title: stored.title,
              slug: stored.slug,
              status: stored.status,
              description: stored.description,
              socialMedia: stored.socialMedia,
              lastSavedByShareLink: false,
              updatedAt: stored.updatedAt,
              dates: (
                vars.data as { dates: Record<string, unknown>[] }
              ).dates.map((d, i) => ({ ...d, id: d.id ?? 200 + i })),
            },
          },
        }),
      },
    });
    await expect.element(beginInputs()).toHaveValue("10:00");
    await page
      .getByRole("button", { name: "Clone current line", exact: true })
      .click();
    await expect.element(dateInputs().nth(1)).toHaveValue("02/05/30");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
    await expect.element(dateInputs().nth(1)).toHaveValue("02/05/30");
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(2);

    const ids = (call: number) =>
      (
        r.apollo.callsOf("eventUpdate")[call].variables.data as {
          dates: { id?: number }[];
        }
      ).dates.map((d) => d.id);
    expect(ids(0)).toEqual([101, undefined]);
    expect(ids(1)).toEqual([101, 201]);
  });

  it("the fields the save answer does not return keep what was typed when the cached event is emitted again", async () => {
    mockWindowFetch();
    const stored = eventFixture({ __typename: "Event" });
    const r = renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "editor",
      handlers: {
        event: updateQueryResult(stored),
        eventUpdate: (vars) => ({
          data: {
            eventUpdate: {
              __typename: "Event",
              id: vars.id,
              ownerId: stored.ownerId,
              title: { de: "Jazzabend!", en: "Jazz night" },
              slug: stored.slug,
              status: stored.status,
              description: stored.description,
              socialMedia: stored.socialMedia,
              lastSavedByShareLink: false,
              updatedAt: stored.updatedAt,
              dates: (vars.data as { dates: Record<string, unknown>[] }).dates,
            },
          },
        }),
      },
    });
    const fee = () => page.getByRole("textbox", { name: "Admission Fee" });
    await expect.element(fee()).toHaveValue("10 Euro");

    await userEvent.fill(fee(), "12 Euro");
    await userEvent.fill(titleDe(), "Jazzabend");
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
    await expect
      .poll(() => JSON.stringify(r.apollo.client.cache.extract()))
      .toContain("Jazzabend!");

    await expect.element(fee()).toHaveValue("12 Euro");
    await userEvent.fill(titleDe(), "Jazzabend 2");
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(2);
    expect(
      present(r.apollo.lastCall("eventUpdate"), "the eventUpdate call")
        .variables.data
    ).toMatchObject({ ticketFee: "12 Euro" });
  });

  it("correcting the Begin after a refused save takes the message away", async () => {
    const r = renderUpdate();
    await userEvent.fill(beginInputs(), "15:00");
    await userEvent.fill(endInputs(), "14:00");
    await page.getByRole("button", { name: "Update" }).click();
    await expect.element(page.getByText(MESSAGE)).toBeVisible();

    await userEvent.fill(beginInputs(), "13:00");
    await expect.element(beginInputs()).toHaveValue("13:00");
    await expect.element(page.getByText(MESSAGE)).not.toBeInTheDocument();
    await expect.element(endInputs()).not.toBeInvalid();
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });
});
