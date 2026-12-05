/**
 * WP0 browser smoke: renderWithProviders (RTL 12 + real Chakra in Chromium),
 * i18n "en", Berlin time zone, recording Apollo link.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { gql } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
import { DangerZoneAlertDialog } from "~/components/ui/DangerZoneAlertDialog";
import { renderWithProviders } from "../../support/render";

describe("WP0 smoke: browser", () => {
  it("DangerZoneAlertDialog unlocks Delete after typing DELETE", async () => {
    const onYes = vi.fn();
    const onNo = vi.fn();
    renderWithProviders(
      <DangerZoneAlertDialog
        title="Delete event"
        message="Really?"
        requireTextualConfirmation
        isOpen
        onYes={onYes}
        onNo={onNo}
      />
    );

    const dialog = page.getByRole("alertdialog");
    await expect.element(dialog).toBeVisible();
    const del = dialog.getByRole("button", { name: "Delete" });
    await expect.element(del).toBeDisabled();

    await userEvent.type(
      dialog.getByRole("textbox", { name: /delete confirmation/i }),
      "DELETE"
    );
    await expect.element(del).toBeEnabled();
    await del.click();
    expect(onYes).toHaveBeenCalledTimes(1);
    expect(onNo).not.toHaveBeenCalled();
  });

  it("records Apollo operations and answers from handlers", async () => {
    const Q = gql`
      query smokeEvents($where: JSON) {
        events(where: $where) {
          totalCount
        }
      }
    `;
    const Comp = () => {
      const { data } = useQuery<{ events?: { totalCount?: number } }>(Q, {
        variables: { where: { status: 4 } },
      });
      return <p>Total: {data?.events?.totalCount ?? "…"}</p>;
    };
    const r = renderWithProviders(<Comp />, {
      handlers: { smokeEvents: { data: { events: { totalCount: 7 } } } },
    });
    await expect.element(page.getByText("Total: 7")).toBeVisible();
    expect(r.apollo.lastCall("smokeEvents")?.variables).toEqual({
      where: { status: 4 },
    });
  });

  it("runs with Europe/Berlin and en-GB", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      "Europe/Berlin"
    );
    expect(new Date("2030-07-01T09:00:00Z").getHours()).toBe(11);
    expect(navigator.language).toBe("en-GB");
  });
});
