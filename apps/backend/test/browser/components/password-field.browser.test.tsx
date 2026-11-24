/**
 * The reveal button of a password field (components/forms/FieldInput.tsx with `type="password"`),
 * rendered in a small form harness. The button toggles the input between hidden (type password)
 * and shown (type text); its accessible name says what a click will do.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { FormProvider, useForm } from "react-hook-form";
import { FieldInput } from "~/components/forms";
import { renderWithProviders } from "../../support/render";
import { BUG_ASSERT } from "./helpers";

const PasswordForm = () => {
  const methods = useForm({ defaultValues: { password: "" } });
  return (
    <FormProvider {...methods}>
      <form>
        <FieldInput
          id="password"
          name="password"
          type="password"
          label="Password"
        />
      </form>
    </FormProvider>
  );
};

const passwordInput = () => page.getByLabelText("Password", { exact: true });
const revealButton = () => page.getByRole("button", { name: /^(Show|Hide)$/ });

describe("FieldInput password reveal", () => {
  it("the reveal button toggles the password between hidden and shown (AG-CM14)", async () => {
    renderWithProviders(<PasswordForm />);
    await expect.element(passwordInput()).toHaveAttribute("type", "password");

    await revealButton().click();
    await expect.element(passwordInput()).toHaveAttribute("type", "text");

    await revealButton().click();
    await expect.element(passwordInput()).toHaveAttribute("type", "password");
  });

  it("[BUG] KB-12103 the reveal button is labelled 'Show' while the password is hidden and 'Hide' while it is shown (AG-CM14)", async () => {
    renderWithProviders(<PasswordForm />);
    await expect.element(passwordInput()).toHaveAttribute("type", "password");

    await expect
      .element(revealButton(), BUG_ASSERT)
      .toHaveAccessibleName("Show");
    await revealButton().click();
    await expect.element(passwordInput()).toHaveAttribute("type", "text");
    await expect
      .element(revealButton(), BUG_ASSERT)
      .toHaveAccessibleName("Hide");
  });
});
