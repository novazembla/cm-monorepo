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
import { userEvent } from "vitest/browser";
import { UsersUpdate } from "~/modules/Users/Update";
import { ProfileUpdate } from "~/modules/Profile/Update";
import type { GqlHandler } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import {
  byId,
  fillUsersCreate,
  never,
  renderUsersCreate,
  submit,
} from "./screens";
import { BUG_ASSERT, textbox } from "./helpers";

const EMAIL_TAKEN = () => ({ errors: [{ message: "Email already taken" }] });
const EMAIL_IN_USE = /The given email address is already in use/;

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

const renderUsersUpdate = (userUpdate: GqlHandler = never) =>
  renderWithProviders(<UsersUpdate />, {
    route: "/users/update/4",
    path: "/users/update/:id",
    user: "administrator",
    handlers: { userRead: { data: { userRead: userFixture() } }, userUpdate },
  });

const renderProfileUpdate = (userProfileUpdate: GqlHandler = never) =>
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

describe("Users Create", () => {
  it("two different passwords show 'The passwords do not match'", async () => {
    renderUsersCreate();
    await fillUsersCreate(["confirmPassword"]);
    await userEvent.type(byId("confirmPassword"), "another-long-password");

    await submit().click();

    await expect
      .element(byId("confirmPassword"))
      .toHaveAccessibleDescription("The passwords do not match");
  });

  it("Users create: an email address that another user has is reported at the Email field", async () => {
    const r = renderUsersCreate({ userCreate: EMAIL_TAKEN });
    await fillUsersCreate();

    await submit().click();

    await expect.poll(() => r.apollo.callsOf("userCreate").length).toBe(1);
    await expect
      .element(textbox("Email Address"), BUG_ASSERT)
      .toHaveAccessibleDescription(EMAIL_IN_USE);
  });

  it("an empty first name shows 'Please enter your first name', as the Profile and Signup forms do", async () => {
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
  it("Users update: an email address that another user has is reported at the Email field", async () => {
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

  it("an emptied email shows 'Please enter your email address', as the Profile form does", async () => {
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
  it("Profile update: an email address that another user has is reported at the Email field", async () => {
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
