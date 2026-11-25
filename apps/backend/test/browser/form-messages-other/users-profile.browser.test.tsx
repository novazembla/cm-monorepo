/**
 * Field error messages of the Users forms (modules/Users/Create.tsx, Update.tsx,
 * forms/UserForm.tsx, forms/ValidationSchemas.ts) and the Profile forms (modules/Profile/Update.tsx,
 * Password.tsx, forms/ValidationSchema.ts; the password form uses the password reset schema).
 *
 * The API rejects an email address that another user has with the error "Email already taken"
 * (packages/api/src/dao/user.ts › daoUserCreate, packages/api/src/services/serviceUser.ts ›
 * userUpdate); the handlers answer with that error.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Create as UsersCreate } from "~/modules/Users/Create";
import { Update as UsersUpdate } from "~/modules/Users/Update";
import { Update as ProfileUpdate } from "~/modules/Profile/Update";
import { Update as ProfilePassword } from "~/modules/Profile/Password";
import { renderWithProviders } from "../../support/render";
import { BUG_ASSERT, textbox } from "./helpers";

const never = () => new Promise<never>(() => undefined);
const EMAIL_TAKEN = () => ({ errors: [{ message: "Email already taken" }] });
const EMAIL_IN_USE = /The given email address is already in use/;
const PASSWORD = "a-long-enough-password";
const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);
const submit = () =>
  page.elementLocator(
    document.querySelector('form button[type="submit"]') as HTMLElement
  );

const userFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 4,
  firstName: "User",
  lastName: "Test",
  email: "user@test.local",
  emailVerified: true,
  role: "user",
  userBanned: false,
  ownsEventImports: false,
  ownsContentOnDelete: false,
  ownsSubmittedSuggestions: false,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

const renderUsersCreate = (
  opts: { language?: "en" | "de"; userCreate?: any } = {}
) =>
  renderWithProviders(<UsersCreate />, {
    route: "/users/create",
    path: "/users/create",
    user: "administrator",
    language: opts.language ?? "en",
    handlers: { userCreate: opts.userCreate ?? never },
  });

const renderUsersUpdate = (userUpdate: any = never) =>
  renderWithProviders(<UsersUpdate />, {
    route: "/users/update/4",
    path: "/users/update/:id",
    user: "administrator",
    handlers: { userRead: { data: { userRead: userFixture() } }, userUpdate },
  });

const renderProfileUpdate = (userProfileUpdate: any = never) =>
  renderWithProviders(<ProfileUpdate />, {
    route: "/profile/update",
    path: "/profile/update",
    user: "editor",
    handlers: {
      userProfileRead: {
        data: {
          userProfileRead: {
            id: 2,
            firstName: "Editor",
            lastName: "Test",
            email: "editor@test.local",
            emailVerified: true,
            profileImageId: null,
            profileImage: null,
          },
        },
      },
      userProfileUpdate,
    },
  });

const fillUsersCreate = async (skip: string[] = []) => {
  await expect.element(byId("confirmPassword")).toBeVisible();
  const values: [string, string][] = [
    ["firstName", "Erika"],
    ["lastName", "Muster"],
    ["email", "erika@test.local"],
    ["password", PASSWORD],
    ["confirmPassword", PASSWORD],
  ];
  for (const [id, text] of values)
    if (!skip.includes(id)) await userEvent.type(byId(id), text);
  if (!skip.includes("role")) {
    // the combobox input carries the field id; Enter picks the first role in the list
    await byId("role").click();
    await userEvent.keyboard("{Enter}");
  }
};

describe("Users Create", () => {
  it("[BUG] KB-10446 an empty password confirmation after a typed password asks for the confirmation, not 'The passwords do not match'", async () => {
    const r = renderUsersCreate();
    await fillUsersCreate(["confirmPassword"]);

    await submit().click();

    await expect.element(byId("confirmPassword")).toBeInvalid();
    await expect
      .element(byId("confirmPassword"), BUG_ASSERT)
      .not.toHaveAccessibleDescription("The passwords do not match");
    expect(r.apollo.callsOf("userCreate")).toHaveLength(0);
  });

  it("two different passwords show 'The passwords do not match'", async () => {
    renderUsersCreate();
    await fillUsersCreate(["confirmPassword"]);
    await userEvent.type(byId("confirmPassword"), "another-long-password");

    await submit().click();

    await expect
      .element(byId("confirmPassword"))
      .toHaveAccessibleDescription("The passwords do not match");
  });

  it("[BUG] KB-10447 German UI: two different passwords show a message at the confirmation field", async () => {
    renderUsersCreate({ language: "de" });
    await fillUsersCreate(["confirmPassword"]);
    await userEvent.type(byId("confirmPassword"), "another-long-password");

    await submit().click();

    await expect.element(byId("confirmPassword")).toBeInvalid();
    await expect
      .element(byId("confirmPassword"), BUG_ASSERT)
      .toHaveAccessibleDescription(/\S/);
  });

  it("[BUG] KB-10449 Users create: an email address that another user has is reported at the Email field", async () => {
    const r = renderUsersCreate({ userCreate: EMAIL_TAKEN });
    await fillUsersCreate();

    await submit().click();

    await expect.poll(() => r.apollo.callsOf("userCreate").length).toBe(1);
    await expect
      .element(textbox("Email Address"), BUG_ASSERT)
      .toHaveAccessibleDescription(EMAIL_IN_USE);
  });

  it("[BUG] KB-10450 an empty first name shows 'Please enter your first name', as the Profile and Signup forms do", async () => {
    const r = renderUsersCreate();
    await fillUsersCreate(["firstName"]);

    await submit().click();

    await expect.element(textbox("First Name")).toBeInvalid();
    await expect
      .element(textbox("First Name"), BUG_ASSERT)
      .toHaveAccessibleDescription("Please enter your first name");
    expect(r.apollo.callsOf("userCreate")).toHaveLength(0);
  });
});

describe("Users Update", () => {
  it("[BUG] KB-10449 Users update: an email address that another user has is reported at the Email field", async () => {
    const r = renderUsersUpdate(EMAIL_TAKEN);
    await expect
      .element(textbox("Email Address"))
      .toHaveValue("user@test.local");

    await userEvent.fill(textbox("Email Address"), "editor@test.local");
    await submit().click();

    await expect.poll(() => r.apollo.callsOf("userUpdate").length).toBe(1);
    await expect
      .element(textbox("Email Address"), BUG_ASSERT)
      .toHaveAccessibleDescription(EMAIL_IN_USE);
  });

  it("[BUG] KB-10450 an emptied email shows 'Please enter your email address', as the Profile form does", async () => {
    const r = renderUsersUpdate();
    await expect
      .element(textbox("Email Address"))
      .toHaveValue("user@test.local");

    await userEvent.clear(textbox("Email Address"));
    await submit().click();

    await expect.element(textbox("Email Address")).toBeInvalid();
    await expect
      .element(textbox("Email Address"), BUG_ASSERT)
      .toHaveAccessibleDescription("Please enter your email address");
    expect(r.apollo.callsOf("userUpdate")).toHaveLength(0);
  });
});

describe("Profile Update", () => {
  it("[BUG] KB-10449 Profile update: an email address that another user has is reported at the Email field", async () => {
    const r = renderProfileUpdate(EMAIL_TAKEN);
    await expect
      .element(textbox("Email Address"))
      .toHaveValue("editor@test.local");

    await userEvent.fill(textbox("Email Address"), "user@test.local");
    await submit().click();

    await expect
      .poll(() => r.apollo.callsOf("userProfileUpdate").length)
      .toBe(1);
    await expect
      .element(textbox("Email Address"), BUG_ASSERT)
      .toHaveAccessibleDescription(EMAIL_IN_USE);
  });

  it("an emptied email shows 'Please enter your email address'", async () => {
    const r = renderProfileUpdate();
    await expect
      .element(textbox("Email Address"))
      .toHaveValue("editor@test.local");

    await userEvent.clear(textbox("Email Address"));
    await submit().click();

    await expect
      .element(textbox("Email Address"))
      .toHaveAccessibleDescription("Please enter your email address");
    expect(r.apollo.callsOf("userProfileUpdate")).toHaveLength(0);
  });
});

describe("Profile password", () => {
  it("[BUG] KB-10446 an empty password confirmation after a typed new password asks to confirm the new password", async () => {
    const r = renderWithProviders(<ProfilePassword />, {
      route: "/profile/password",
      path: "/profile/password",
      user: "editor",
      handlers: { userProfilePasswordUpdate: never },
    });
    await expect.element(byId("confirmPassword")).toBeVisible();
    await userEvent.type(byId("newPassword"), PASSWORD);

    await submit().click();

    await expect.element(byId("confirmPassword")).toBeInvalid();
    await expect
      .element(byId("confirmPassword"), BUG_ASSERT)
      .toHaveAccessibleDescription("Please confirm your new password");
    expect(r.apollo.callsOf("userProfilePasswordUpdate")).toHaveLength(0);
  });
});
