/**
 * Round two, admin SPA: the shared toast hook (hooks/useSuccessToast.ts) and the
 * danger-zone confirmation dialog (components/ui/DangerZoneAlertDialog.tsx).
 *
 * No screen calls useAppToast with a status other than "success" today, so a small
 * harness component calls it directly. Chakra keeps toasts on screen for 6 s, also across
 * tests, so each toast is found by a title unique to its test. The first match is the visible toast.
 */
import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import i18n from "i18next";
import { useAppToast } from "~/hooks/useSuccessToast";
import { DangerZoneAlertDialog } from "~/components/ui/DangerZoneAlertDialog";
import { system } from "~/theme/system";
import { renderWithProviders } from "../../support/render";

type ToastStatus = "success" | "error" | "warning" | "info";

const ToastHarness = ({
  title,
  status,
}: {
  title: string;
  status: ToastStatus;
}) => {
  const toast = useAppToast(title, "Message", status);
  return (
    <button type="button" onClick={() => toast()}>
      Show toast
    </button>
  );
};

/** Computed colour of a theme token, as the browser reports it. */
const cssColor = (value: string) => {
  const probe = document.createElement("span");
  probe.style.backgroundColor = value;
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return rgb;
};

const showToast = async (title: string, status: ToastStatus) => {
  renderWithProviders(<ToastHarness title={title} status={status} />);
  await page.getByRole("button", { name: "Show toast" }).click();
  const wrapper = page.getByRole("status").filter({ hasText: title }).first();
  await expect.element(wrapper).toBeVisible();
  // The status colour sits on the toast's surface: the status element itself or its first descendant with a background.
  const root = wrapper.element();
  const surface = [root, ...root.querySelectorAll("*")].find(
    (el) => getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)"
  );
  const toast = page.elementLocator((surface ?? root) as Element);
  await expect.element(toast).toBeVisible();
  return toast;
};

describe("useAppToast", () => {
  it("a success toast uses the success colour (control)", async () => {
    const toast = await showToast("Toast success control", "success");

    expect(getComputedStyle(toast.element()).backgroundColor).toBe(
      cssColor(system.token("colors.green.100"))
    );
  });

  it("an error toast uses the error colour, not the success colour", async () => {
    const toast = await showToast("Toast error status", "error");

    expect(getComputedStyle(toast.element()).backgroundColor).toBe(
      cssColor(system.token("colors.red.100"))
    );
  });
});

describe("DangerZoneAlertDialog", () => {
  it("the dialog's buttons are translated in the German UI", async () => {
    await i18n.changeLanguage("de");
    renderWithProviders(
      <DangerZoneAlertDialog
        title="Bitte bestätigen"
        message="Wirklich löschen?"
        isOpen={true}
        onNo={vi.fn()}
        onYes={vi.fn()}
      />
    );
    const dialog = page.getByRole("alertdialog");
    await expect.element(dialog).toMatchTextContent(/Wirklich löschen\?/);

    await expect
      .element(dialog.getByRole("button", { name: "Abbrechen", exact: true }))
      .toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "Löschen", exact: true }))
      .toBeVisible();
  });
});
