/**
 * The edit link dialog of the Location and Event update screens (src/share/ShareLinksDialog.tsx) and
 * the notice that the last change came through an edit link.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { PublishStatus } from "@culturemap/core";
import { EventsUpdate } from "~/modules/Events/Update";
import { LocationsUpdate } from "~/modules/Locations/Update";
import {
  defaultExpiryDay,
  dayValue,
  expiryDayRange,
  expiryOfDay,
} from "~/share/shareLinkOperations";
import {
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers, GqlVariables } from "../../support/apollo";
import {
  eventFixture,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";
import { NO_MAP } from "../locations/helpers";

const URL_ONE =
  "http://admin.example/share#AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

const link = (id: number, o: Record<string, unknown> = {}) => ({
  id,
  subject: "Location",
  recordId: 21,
  note: "",
  createdAt: new Date(Date.now() - 3_600_000).toISOString(),
  expiresAt: inDays(14).toISOString(),
  lastUsedAt: null,
  lastSavedAt: null,
  createdBy: { id: 2, firstName: "Edith", lastName: "Editor" },
  ...o,
});

const shareHandlers = (open: Record<string, unknown>[] = []): GqlHandlers => {
  let current = open;
  return {
    shareLinks: () => ({ data: { shareLinks: current } }),
    shareLinkCreate: (v) => {
      const created = link(31, { note: v.note ?? "" });
      current = [created, ...current];
      return { data: { shareLinkCreate: { url: URL_ONE, link: created } } };
    },
    shareLinkRevoke: (v) => {
      current = current.filter((l) => l.id !== v.id);
      return { data: { shareLinkRevoke: { result: true } } };
    },
  };
};

const renderLocation = (
  o: {
    user?: "editor" | "contributor" | "administrator";
    location?: Record<string, unknown>;
    links?: Record<string, unknown>[];
  } = {}
) => {
  mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: o.user ?? "editor",
    handlers: {
      ...locationHandlers({ location: o.location ?? locationFixture() }),
      ...shareHandlers(o.links),
    },
    config: NO_MAP,
  });
};

const shareButton = () => page.getByRole("button", { name: "Share" });
const dialog = () => page.getByRole("dialog", { name: "Edit link" });
const dateField = () =>
  dialog().getByRole("textbox", { name: "Valid until", exact: true });

// the field shows dd/MM/yy in English
const shownDay = (d: Date) =>
  [d.getDate(), d.getMonth() + 1, d.getFullYear() % 100]
    .map((n) => String(n).padStart(2, "0"))
    .join("/");
const shownOfValue = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return shownDay(new Date(y, m - 1, d));
};
const atNoon = (days: number) => {
  const d = inDays(days);
  d.setHours(12, 0, 0, 0);
  return d;
};
// the calendar names a day button "Choose Friday, 3 May 2030", the selected one "Selected date. Friday, 3 May 2030"
const dayButton = (d: Date) =>
  page.getByRole("button", {
    name: new RegExp(
      `^(?:Choose |Selected date\\. ).*\\b${d.getDate()} ${d.toLocaleString("en-GB", { month: "long" })} ${d.getFullYear()}$`
    ),
  });

const openDialog = async () => {
  await expect.element(shareButton()).toBeVisible();
  await shareButton().click();
  await expect.element(dialog()).toBeVisible();
};

describe("Edit link dialog", () => {
  it("is offered to an editor and an administrator, with a 14 day default", async () => {
    renderLocation({ user: "administrator" });

    await openDialog();

    await expect
      .element(dateField())
      .toHaveValue(shownOfValue(defaultExpiryDay()));
    await expect
      .element(dialog().getByRole("button", { name: "Create link" }))
      .toBeEnabled();
    await expect.element(dialog().getByText("No open links")).toBeVisible();
  });

  it("is not offered to a contributor", async () => {
    renderLocation({ user: "contributor" });

    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");
    expect(shareButton().elements()).toHaveLength(0);
  });

  it("is offered on the event screen too, and asks for an event", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "editor",
      handlers: {
        event: updateQueryResult(eventFixture()),
        ...shareHandlers(),
      },
    });

    await openDialog();
    await dialog().getByRole("button", { name: "Create link" }).click();

    await expect.poll(() => r.apollo.callsOf("shareLinkCreate").length).toBe(1);
    expect(r.apollo.lastCall("shareLinkCreate")?.variables).toMatchObject({
      subject: "Event",
      id: 12,
    });
  });

  it("creates a link with the default expiry and a note, shows its address and copies it", async () => {
    const r = renderLocation();

    await openDialog();
    await dialog()
      .getByRole("textbox", { name: /Note/ })
      .fill("For the museum");
    await dialog().getByRole("button", { name: "Create link" }).click();

    await expect
      .element(dialog().getByRole("textbox", { name: "Link" }))
      .toHaveValue(URL_ONE);
    const sent = r.apollo.lastCall("shareLinkCreate")?.variables;
    expect(sent).toMatchObject({
      subject: "Location",
      id: 21,
      note: "For the museum",
    });
    // the untouched date is the API's own default
    expect(sent?.expiresAt).toBeUndefined();

    // the new link is in the list
    await expect
      .element(dialog().getByRole("cell", { name: "For the museum" }))
      .toBeVisible();

    // the test browser has no clipboard permission: the write is answered here and read back
    const write = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    try {
      await dialog().getByRole("button", { name: "Copy link" }).click();
      await expect
        .element(dialog().getByRole("button", { name: "Copied" }))
        .toBeVisible();
      expect(write).toHaveBeenCalledWith(URL_ONE);
    } finally {
      write.mockRestore();
    }
  });

  const expectSentDay = async (
    r: ReturnType<typeof renderLocation>,
    day: string
  ) => {
    await dialog().getByRole("button", { name: "Create link" }).click();
    await expect.poll(() => r.apollo.callsOf("shareLinkCreate").length).toBe(1);
    // the chosen day ends at its last millisecond, in the editor's time zone
    const sent = new Date(
      r.apollo.lastCall("shareLinkCreate")?.variables.expiresAt as string
    );
    expect(dayValue(sent)).toBe(day);
    expect([
      sent.getHours(),
      sent.getMinutes(),
      sent.getSeconds(),
      sent.getMilliseconds(),
    ]).toEqual([23, 59, 59, 999]);
  };

  // a day next to the default one, in the month the calendar opens on
  const neighbourOfDefault = () => {
    const [y, m, d] = defaultExpiryDay().split("-").map(Number);
    return new Date(y, m - 1, d > 1 ? d - 1 : d + 1);
  };

  it("sends the day picked in the calendar as the end of that day", async () => {
    const r = renderLocation();
    const picked = neighbourOfDefault();

    await openDialog();
    await dateField().click();
    // the calendar shows above the dialog and can be clicked
    await expect.element(dayButton(picked)).toBeVisible();
    await dayButton(picked).click();

    await expect.element(dateField()).toHaveValue(shownDay(picked));
    await expect.element(dialog()).toBeVisible();
    await expectSentDay(r, dayValue(picked));
  });

  it("sends the day typed into the field as the end of that day", async () => {
    const r = renderLocation();
    const typed = atNoon(30);

    await openDialog();
    await dateField().click();
    await userEvent.fill(dateField(), shownDay(typed));
    await userEvent.tab();

    await expect.element(dateField()).toHaveValue(shownDay(typed));
    await expectSentDay(r, dayValue(typed));
  });

  it("takes a day chosen from the keyboard in the calendar and keeps the dialog open", async () => {
    const r = renderLocation();
    const picked = neighbourOfDefault();
    const [y, m, d] = defaultExpiryDay().split("-").map(Number);
    const steps = picked.getDate() < d ? "{ArrowLeft}" : "{ArrowRight}";

    await openDialog();
    await dateField().click();
    await expect.element(dayButton(new Date(y, m - 1, d))).toBeVisible();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(dayButton(new Date(y, m - 1, d))).toHaveFocus();
    await userEvent.keyboard(`${steps}{Enter}`);

    await expect.element(dateField()).toHaveValue(shownDay(picked));
    await expect.element(dialog()).toBeVisible();
    await expectSentDay(r, dayValue(picked));
  });

  it("keeps the calendar inside the screen when the dialog fills a small one", async () => {
    await page.viewport(360, 640);
    try {
      renderLocation();
      const [y, m, d] = defaultExpiryDay().split("-").map(Number);

      await openDialog();
      await dateField().click();
      const day = dayButton(new Date(y, m - 1, d));
      await expect.element(day).toBeVisible();

      const content = (day.element() as HTMLElement).closest(
        '[data-part="content"]'
      ) as HTMLElement;
      const box = content.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(window.innerWidth);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    } finally {
      await page.viewport(1280, 900);
    }
  });

  const monthHeading = (d: Date) =>
    page.getByText(
      d.toLocaleString("en-GB", { month: "long", year: "numeric" }),
      { exact: true }
    );

  it("opens the calendar on the month and year of the shown day, and on the typed day's after it is typed", async () => {
    renderLocation();
    const [y, m, d] = defaultExpiryDay().split("-").map(Number);
    const typed = atNoon(80);

    await openDialog();
    await dateField().click();
    await expect.element(monthHeading(new Date(y, m - 1, d))).toBeVisible();

    await userEvent.fill(dateField(), shownDay(typed));
    await userEvent.tab();
    await expect.element(dateField()).toHaveValue(shownDay(typed));
    await dateField().click();
    await expect.element(monthHeading(typed)).toBeVisible();
  });

  it("does not start on the calendar: the note has the focus when the dialog opens", async () => {
    renderLocation();

    await openDialog();

    await expect
      .element(dialog().getByRole("textbox", { name: /Note/ }))
      .toHaveFocus();
    await expect
      .element(page.getByRole("button", { name: /^Choose / }).first())
      .not.toBeInTheDocument();
  });

  it("keeps the previous day when a day beyond 90 days is typed", async () => {
    const r = renderLocation();

    await openDialog();
    await userEvent.fill(dateField(), shownDay(atNoon(120)));
    await userEvent.tab();

    await expect
      .element(dateField())
      .toHaveValue(shownOfValue(defaultExpiryDay()));
    await expect
      .element(dialog().getByRole("button", { name: "Create link" }))
      .toBeEnabled();
    await dialog().getByRole("button", { name: "Create link" }).click();
    await expect.poll(() => r.apollo.callsOf("shareLinkCreate").length).toBe(1);
    // nothing was changed, so the API's own default applies
    expect(
      r.apollo.lastCall("shareLinkCreate")?.variables.expiresAt
    ).toBeUndefined();
  });

  it("keeps the previous day when a day in the past is typed", async () => {
    renderLocation();

    await openDialog();
    await userEvent.fill(dateField(), shownDay(atNoon(-3)));
    await userEvent.tab();

    await expect
      .element(dateField())
      .toHaveValue(shownOfValue(defaultExpiryDay()));
  });

  it("does not let the calendar choose the day after the last one", async () => {
    renderLocation();
    const range = expiryDayRange();
    const [y, m, d] = range.max.split("-").map(Number);
    const last = new Date(y, m - 1, d);
    const after = new Date(y, m - 1, d + 1);
    const [dy, dm] = defaultExpiryDay().split("-").map(Number);
    const months = (after.getFullYear() - dy) * 12 + after.getMonth() + 1 - dm;

    await openDialog();
    await dateField().click();
    for (let i = 0; i < months; i++) {
      await page.getByRole("button", { name: "Switch to next month" }).click();
    }

    await expect.element(dayButton(last)).toBeEnabled();
    await expect.element(dayButton(after)).toBeDisabled();
  });

  it("starts the next link from the default date and an empty note", async () => {
    const r = renderLocation();

    await openDialog();
    await userEvent.fill(dateField(), shownDay(atNoon(30)));
    await userEvent.tab();
    await dialog().getByRole("textbox", { name: /Note/ }).fill("First");
    await dialog().getByRole("button", { name: "Create link" }).click();
    await expect
      .element(dialog().getByRole("textbox", { name: "Link" }))
      .toHaveValue(URL_ONE);

    await dialog().getByRole("button", { name: "Create another link" }).click();

    await expect
      .element(dateField())
      .toHaveValue(shownOfValue(defaultExpiryDay()));
    await expect
      .element(dialog().getByRole("textbox", { name: /Note/ }))
      .toHaveValue("");
    await dialog().getByRole("button", { name: "Create link" }).click();
    await expect.poll(() => r.apollo.callsOf("shareLinkCreate").length).toBe(2);
    // the untouched default is the API's own
    expect(
      r.apollo.lastCall("shareLinkCreate")?.variables.expiresAt
    ).toBeUndefined();
  });

  it("lists the open links and revokes one after a confirmation", async () => {
    const r = renderLocation({
      links: [
        link(41, {
          note: "Museum",
          lastUsedAt: new Date().toISOString(),
        }),
        link(42, { note: "Gallery" }),
      ],
    });

    await openDialog();

    await expect
      .element(dialog().getByRole("cell", { name: "Museum" }))
      .toBeVisible();
    await expect
      .element(dialog().getByRole("cell", { name: "Gallery" }))
      .toBeVisible();
    await expect
      .element(dialog().getByRole("cell", { name: "Edith Editor" }).first())
      .toBeVisible();
    await expect
      .element(dialog().getByRole("cell", { name: "Never" }).first())
      .toBeVisible();

    await dialog().getByRole("button", { name: "Revoke link" }).first().click();
    const confirm = page.getByRole("alertdialog", {
      name: "Revoke this link?",
    });
    await expect.element(confirm).toBeVisible();

    // cancelling sends nothing
    await confirm.getByRole("button", { name: "Cancel" }).click();
    expect(r.apollo.callsOf("shareLinkRevoke")).toHaveLength(0);

    await dialog().getByRole("button", { name: "Revoke link" }).first().click();
    await page
      .getByRole("alertdialog", { name: "Revoke this link?" })
      .getByRole("button", { name: "Revoke link" })
      .click();

    await expect.poll(() => r.apollo.callsOf("shareLinkRevoke").length).toBe(1);
    expect(r.apollo.lastCall("shareLinkRevoke")?.variables).toEqual({ id: 41 });
    await expect
      .element(dialog().getByRole("cell", { name: "Museum" }))
      .not.toBeInTheDocument();
    await expect
      .element(dialog().getByRole("cell", { name: "Gallery" }))
      .toBeVisible();
  });

  it("does not leave the shown address behind when the dialog is closed and opened again", async () => {
    renderLocation();

    await openDialog();
    await dialog().getByRole("button", { name: "Create link" }).click();
    await expect
      .element(dialog().getByRole("textbox", { name: "Link" }))
      .toHaveValue(URL_ONE);
    await dialog().getByRole("button", { name: "Close" }).click();
    await expect.element(dialog()).not.toBeInTheDocument();

    await shareButton().click();

    await expect
      .element(dialog().getByRole("button", { name: "Create link" }))
      .toBeVisible();
    expect(
      dialog().getByRole("textbox", { name: "Link" }).elements()
    ).toHaveLength(0);
  });

  it("puts the copy button in the end corner of the address field", async () => {
    renderLocation();

    await openDialog();
    await dialog().getByRole("button", { name: "Create link" }).click();
    const field = dialog().getByRole("textbox", { name: "Link" });
    await expect.element(field).toHaveValue(URL_ONE);

    const input = (field.element() as HTMLElement).getBoundingClientRect();
    const button = (
      dialog()
        .getByRole("button", { name: "Copy link" })
        .element() as HTMLElement
    ).getBoundingClientRect();
    // inside the field, at its end, and not taller than it
    expect(button.right).toBeLessThanOrEqual(input.right);
    expect(input.right - button.right).toBeLessThan(8);
    expect(button.top).toBeGreaterThanOrEqual(input.top);
    expect(button.bottom).toBeLessThanOrEqual(input.bottom);
  });

  it("shows the general error when the link cannot be made", async () => {
    mockWindowFetch();
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      user: "editor",
      handlers: {
        ...locationHandlers(),
        ...shareHandlers(),
        shareLinkCreate: { errors: [{ message: "boom" }], data: null },
      },
      config: NO_MAP,
    });

    await openDialog();
    await dialog().getByRole("button", { name: "Create link" }).click();

    await expect
      .element(dialog().getByText(/Something went wrong/))
      .toBeVisible();
    expect(
      dialog().getByRole("textbox", { name: "Link" }).elements()
    ).toHaveLength(0);
  });
});

describe("Notice that the last change came through an edit link", () => {
  it("is shown to an editor on the location when the last change came through a link", async () => {
    renderLocation({
      location: locationFixture({ lastSavedByShareLink: true }),
    });

    await expect
      .element(page.getByText("Changed through an edit link"))
      .toBeVisible();
  });

  it("is not shown when the last change was made in the admin app, or when the answer is null", async () => {
    renderLocation({
      location: locationFixture({ lastSavedByShareLink: false }),
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");
    expect(
      page.getByText("Changed through an edit link").elements()
    ).toHaveLength(0);
  });

  it("is shown on the event screen", async () => {
    mockWindowFetch();
    renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "editor",
      handlers: {
        event: updateQueryResult(eventFixture({ lastSavedByShareLink: true })),
        ...shareHandlers(),
      },
    });

    await expect
      .element(page.getByText("Changed through an edit link"))
      .toBeVisible();
  });

  it("is not shown to a contributor, whose answer is null", async () => {
    renderLocation({
      user: "contributor",
      location: locationFixture({ lastSavedByShareLink: null }),
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");
    expect(
      page.getByText("Changed through an edit link").elements()
    ).toHaveLength(0);
  });
});

describe("Notice that the last change came through an edit link: after the editor saved", () => {
  const noticeText = "Changed through an edit link";
  const updateButton = () => page.getByRole("button", { name: "Update" });

  it("is gone from the location screen after a successful save, without a reload", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      user: "editor",
      handlers: {
        ...locationHandlers({
          location: locationFixture({
            __typename: "Location",
            lastSavedByShareLink: true,
          }),
        }),
        ...shareHandlers(),
        // the API answers false: the editor's save is the latest change
        locationUpdate: (v: GqlVariables) => ({
          data: {
            locationUpdate: {
              __typename: "Location",
              id: v.id,
              ownerId: 2,
              title: { de: "Haus am See", en: "House by the lake" },
              slug: { de: "haus-am-see", en: "house-by-the-lake" },
              status: PublishStatus.PUBLISHED,
              description: { de: "", en: "" },
              lastSavedByShareLink: false,
              updatedAt: new Date().toISOString(),
            },
          },
        }),
      },
      config: NO_MAP,
    });
    await expect.element(page.getByText(noticeText)).toBeVisible();

    await updateButton().click();

    await expect.poll(() => r.apollo.callsOf("locationUpdate")).toHaveLength(1);
    await expect
      .poll(() => page.getByText(noticeText).elements())
      .toHaveLength(0);
  });

  it("is gone from the event screen after a successful save, without a reload", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "editor",
      config: { mapStyleUrl: "" },
      handlers: {
        event: updateQueryResult(
          eventFixture({ __typename: "Event", lastSavedByShareLink: true })
        ),
        ...shareHandlers(),
        eventUpdate: (v: GqlVariables) => ({
          data: {
            eventUpdate: {
              __typename: "Event",
              id: v.id,
              ownerId: 2,
              title: { de: "Konzert", en: "Concert" },
              slug: { de: "konzert", en: "concert" },
              status: PublishStatus.PUBLISHED,
              description: { de: "", en: "" },
              socialMedia: {},
              lastSavedByShareLink: false,
              updatedAt: new Date().toISOString(),
            },
          },
        }),
      },
    });
    await expect.element(page.getByText(noticeText)).toBeVisible();

    await updateButton().click();

    await expect.poll(() => r.apollo.callsOf("eventUpdate")).toHaveLength(1);
    await expect
      .poll(() => page.getByText(noticeText).elements())
      .toHaveLength(0);
  });
});

describe("Expiry of a chosen day", () => {
  // the tests run in Europe/Berlin (CEST, UTC+2, in summer)
  const NOW = new Date("2030-04-20T10:00:00.000Z");

  it("ends the day at 23:59:59.999 local time", () => {
    expect(expiryOfDay("2030-05-01", NOW).toISOString()).toBe(
      "2030-05-01T21:59:59.999Z"
    );
    // in winter time (UTC+1)
    expect(
      expiryOfDay(
        "2030-12-01",
        new Date("2030-11-20T10:00:00.000Z")
      ).toISOString()
    ).toBe("2030-12-01T22:59:59.999Z");
  });

  it("holds the lower bound: at least one hour (and a margin) from now", () => {
    // the day is today, 29 minutes before it ends: too close
    const late = new Date("2030-04-20T21:30:00.000Z");
    expect(expiryOfDay("2030-04-20", late).toISOString()).toBe(
      "2030-04-20T22:35:00.000Z"
    );
    // a day in the past is lifted to the same bound
    expect(expiryOfDay("2030-04-01", late).toISOString()).toBe(
      "2030-04-20T22:35:00.000Z"
    );
  });

  it("holds the upper bound: at most 90 days (less a margin) from now", () => {
    expect(expiryOfDay("2031-12-31", NOW).toISOString()).toBe(
      "2030-07-19T09:55:00.000Z"
    );
  });

  it("offers the days from the first possible one to the last possible one", () => {
    expect(expiryDayRange(NOW)).toEqual({
      min: "2030-04-20",
      max: "2030-07-19",
    });
    // after 22:55 local time today can no longer hold a link of one hour
    expect(expiryDayRange(new Date("2030-04-20T21:00:00.000Z")).min).toBe(
      "2030-04-21"
    );
  });
});
