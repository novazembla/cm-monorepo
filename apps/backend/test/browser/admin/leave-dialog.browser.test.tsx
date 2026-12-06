/**
 * Leaving a form with unsaved changes through an in-app navigation asks in the app's own dialog
 * (components/forms/FormNavigationBlock.tsx). Reload and closing the tab keep the browser's question.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { ConfirmDialog } from "~/components/ui/ConfirmDialog";
import { EventsUpdate } from "~/modules/Events/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  eventFixture,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });
const leaveDialog = () =>
  page.getByRole("alertdialog", { name: "Unsaved changes" });

const renderDirty = async () => {
  mockWindowFetch();
  const confirm = vi.spyOn(window, "confirm");
  const r = renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    config: { mapStyleUrl: "" },
    handlers: { event: updateQueryResult(eventFixture()) },
  });
  await expect.element(titleDe()).toHaveValue("Jazzabend");
  await userEvent.type(titleDe(), " live");
  await expect.poll(() => typeof window.onbeforeunload).toBe("function");
  return { r, confirm };
};

describe("Leaving a dirty form inside the app", () => {
  it("asks in the app's dialog, not in the browser's; Cancel stays on the form with the text", async () => {
    const { r, confirm } = await renderDirty();

    r.history.push("/events");

    await expect.element(leaveDialog()).toBeVisible();
    await expect
      .element(
        leaveDialog().getByText(
          "It looks like you've unsaved changes. Leave without saving?"
        )
      )
      .toBeVisible();
    await leaveDialog().getByRole("button", { name: "Cancel" }).click();

    await expect.element(leaveDialog()).not.toBeInTheDocument();
    expect(r.history.location.pathname).toBe("/events/update/12");
    await expect.element(titleDe()).toHaveValue("Jazzabend live");
    expect(confirm).not.toHaveBeenCalled();

    // the guard stays armed: a second attempt asks again
    r.history.push("/events");
    await expect.element(leaveDialog()).toBeVisible();
  });

  it("'Leave without saving' goes on to the page asked for", async () => {
    const { r } = await renderDirty();

    r.history.push("/events");
    await leaveDialog()
      .getByRole("button", { name: "Leave without saving" })
      .click();

    await expect.poll(() => r.history.location.pathname).toBe("/events");
  });
});

const background = (button: { element: () => Element }) =>
  getComputedStyle(button.element()).backgroundColor;
const isFilled = (color: string) =>
  color !== "rgba(0, 0, 0, 0)" && color !== "rgb(255, 255, 255)";

describe("The two looks of the confirm dialog", () => {
  const renderAsk = (destructive: boolean) =>
    renderWithProviders(
      <ConfirmDialog
        isOpen
        destructive={destructive}
        title="Question"
        yesLabel="Do it"
        onNo={() => undefined}
        onYes={() => undefined}
      />,
      { user: "editor", handlers: {} }
    );
  const cancel = () => page.getByRole("button", { name: "Cancel" });
  const yes = () => page.getByRole("button", { name: "Do it" });

  it("makes Yes the primary button and Cancel the secondary one by default", async () => {
    renderAsk(false);

    await expect.element(yes()).toBeVisible();
    expect(isFilled(background(yes()))).toBe(true);
    expect(isFilled(background(cancel()))).toBe(false);
    await expect.element(cancel()).toHaveFocus();
  });

  it("makes Cancel the primary button and Yes red with white text when destructive", async () => {
    renderAsk(true);

    await expect.element(yes()).toBeVisible();
    expect(isFilled(background(cancel()))).toBe(true);
    expect(isFilled(background(yes()))).toBe(true);
    // red, not the wine of the primary button
    expect(background(yes())).not.toBe(background(cancel()));
    expect(getComputedStyle(yes().element()).color).toBe("rgb(255, 255, 255)");
    await expect.element(cancel()).toHaveFocus();
  });
});
