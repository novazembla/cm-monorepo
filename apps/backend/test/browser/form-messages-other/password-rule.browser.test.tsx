/**
 * The password rules of the four password forms (Signup, password reset, Users create, Profile
 * password): an empty confirmation asks to confirm, two different passwords show a mismatch
 * message in both languages, a short password names the minimum length. One row per case and
 * screen.
 */
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
  PASSWORD,
  byId,
  fillSignup,
  fillUsersCreate,
  renderProfilePassword,
  renderReset,
  renderSignup,
  renderUsersCreate,
  submit,
} from "./screens";

const OTHER = "another-long-password";
const MISMATCH_DE = "Die Passwörter stimmen nicht überein";

type Language = "en" | "de";
type Result = { apollo: { callsOf(name: string): unknown[] } };

const SCREENS = {
  signup: {
    render: (language: Language): Result => renderSignup(language),
    passwordId: "password",
    mutation: "userSignup",
    prefill: () => fillSignup(["password", "confirmPassword"]),
  },
  reset: {
    render: (language: Language): Result => renderReset(language),
    passwordId: "newPassword",
    mutation: "authPasswordReset",
    prefill: async () => undefined,
  },
  "users-create": {
    render: (language: Language): Result => renderUsersCreate({ language }),
    passwordId: "password",
    mutation: "userCreate",
    prefill: () => fillUsersCreate(["password", "confirmPassword"]),
  },
  "profile-password": {
    render: (language: Language): Result => renderProfilePassword(language),
    passwordId: "newPassword",
    mutation: "userProfilePasswordUpdate",
    prefill: async () => undefined,
  },
} as const;

type Row = {
  title: string;
  screen: keyof typeof SCREENS;
  language: Language;
  fill: { password: string; confirm?: string };
  /** the field that shows the message: the confirmation, or the password itself for a short one */
  at: "confirmation" | "password";
  expected: string | RegExp;
};

const emptyConfirmation = (
  title: string,
  screen: keyof typeof SCREENS,
  expected: string
): Row => ({
  title,
  screen,
  language: "en",
  fill: { password: PASSWORD },
  at: "confirmation",
  expected,
});
const mismatch = (title: string, screen: keyof typeof SCREENS): Row => ({
  title,
  screen,
  language: "de",
  fill: { password: PASSWORD, confirm: OTHER },
  at: "confirmation",
  expected: MISMATCH_DE,
});
const tooShort = (title: string, screen: keyof typeof SCREENS): Row => ({
  title,
  screen,
  language: "de",
  fill: { password: "kurz", confirm: "kurz" },
  at: "password",
  expected: /10/,
});

const ROWS: Row[] = [
  emptyConfirmation(
    "Signup: an empty password confirmation after a typed password asks to confirm the password",
    "signup",
    "Please confirm your password"
  ),
  mismatch(
    "Signup: German UI: two different passwords show a message at the confirmation field",
    "signup"
  ),
  tooShort(
    "Signup: German UI: a short password names the minimum length of 10 characters",
    "signup"
  ),
  emptyConfirmation(
    "Password reset: an empty password confirmation after a typed new password asks to confirm the new password",
    "reset",
    "Please confirm your new password"
  ),
  mismatch(
    "Password reset: German UI: two different new passwords show a message at the confirmation field",
    "reset"
  ),
  tooShort(
    "Password reset: German UI: a short new password names the minimum length of 10 characters",
    "reset"
  ),
  emptyConfirmation(
    "Users Create: an empty password confirmation after a typed password asks for the confirmation, not 'The passwords do not match'",
    "users-create",
    "Please confirm your password"
  ),
  mismatch(
    "Users Create: German UI: two different passwords show a message at the confirmation field",
    "users-create"
  ),
  tooShort(
    "Users Create: German UI: a short password names the minimum length of 10 characters",
    "users-create"
  ),
  emptyConfirmation(
    "Profile password: an empty password confirmation after a typed new password asks to confirm the new password",
    "profile-password",
    "Please confirm your new password"
  ),
  mismatch(
    "Profile password: German UI: two different new passwords show a message at the confirmation field",
    "profile-password"
  ),
  tooShort(
    "Profile password: German UI: a short new password names the minimum length of 10 characters",
    "profile-password"
  ),
];

describe("password rule", () => {
  it.each(ROWS)("$title", async (row) => {
    const screen = SCREENS[row.screen];
    const r = screen.render(row.language);
    await expect.element(byId("confirmPassword")).toBeVisible();
    await screen.prefill();
    await userEvent.type(byId(screen.passwordId), row.fill.password);
    if (row.fill.confirm)
      await userEvent.type(byId("confirmPassword"), row.fill.confirm);

    await submit().click();

    const field = byId(
      row.at === "confirmation" ? "confirmPassword" : screen.passwordId
    );
    await expect.element(field).toBeInvalid();
    await expect.element(field).toHaveAccessibleDescription(row.expected);
    expect(r.apollo.callsOf(screen.mutation)).toHaveLength(0);
  });
});
