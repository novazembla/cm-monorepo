/**
 * Validation schemas of login, signup, password request and reset, the profile form and the Users module.
 * Messages that the form-messages browser tests already show are not repeated: these tests assert which
 * field fails, with which rule and with which translation key.
 *
 * The password schemas import the `~/config` barrel, which also pulls in the UI stack (Leaflet needs
 * `window`). It is replaced by the leaf module with the validation settings.
 *
 * Targets:
 * - apps/backend/src/validation/UserLoginValidationSchema.ts › UserLoginValidationSchema
 * - apps/backend/src/validation/UserSignupValidationSchema.ts › UserSignupValidationSchema
 * - apps/backend/src/validation/PasswordRequestValidationSchema.ts › PasswordRequestValidationSchema
 * - apps/backend/src/validation/PasswordResetValidationSchema.ts › PasswordResetValidationSchema
 * - apps/backend/src/modules/Profile/forms/ValidationSchema.ts › UserProfileUpdateValidationSchema
 * - apps/backend/src/modules/Users/forms/ValidationSchemas.ts › ModuleUsersUpdateSchema
 * - apps/backend/src/modules/Users/forms/ValidationSchemas.ts › ModuleUsersCreateSchema
 * - apps/backend/src/validation/yupIsFieldRequired.ts › yupIsFieldRequired
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AnyObjectSchema, ValidationError } from "yup";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let Login: AnyObjectSchema;
let Signup: AnyObjectSchema;
let PasswordRequest: AnyObjectSchema;
let PasswordReset: AnyObjectSchema;
let ProfileUpdate: AnyObjectSchema;
let UsersUpdate: AnyObjectSchema;
let UsersCreate: AnyObjectSchema;
let yupIsFieldRequired: (
  key: string,
  schema: AnyObjectSchema | undefined
) => boolean;
let passwordMinimumLength: number;

beforeAll(async () => {
  await import("~/config/translations");
  ({ passwordMinimumLength } = await import("~/config/validation"));
  ({ UserLoginValidationSchema: Login } = await import(
    "~/validation/UserLoginValidationSchema"
  ));
  ({ UserSignupValidationSchema: Signup } = await import(
    "~/validation/UserSignupValidationSchema"
  ));
  ({ PasswordRequestValidationSchema: PasswordRequest } = await import(
    "~/validation/PasswordRequestValidationSchema"
  ));
  ({ PasswordResetValidationSchema: PasswordReset } = await import(
    "~/validation/PasswordResetValidationSchema"
  ));
  ({ UserProfileUpdateValidationSchema: ProfileUpdate } = await import(
    "~/modules/Profile/forms/ValidationSchema"
  ));
  ({
    ModuleUsersUpdateSchema: UsersUpdate,
    ModuleUsersCreateSchema: UsersCreate,
  } = await import("~/modules/Users/forms/ValidationSchemas"));
  ({ yupIsFieldRequired } = await import("~/validation/yupIsFieldRequired"));
});

const password = () => "x".repeat(passwordMinimumLength);

/** path → first message of every failing field (all errors are collected, none thrown). */
const errorsOf = async (
  schema: AnyObjectSchema,
  values: Record<string, unknown>
) => {
  try {
    await schema.validate(values, { abortEarly: false });
    return {} as Record<string, string>;
  } catch (e) {
    const out: Record<string, string> = {};
    for (const inner of (e as ValidationError).inner)
      out[inner.path as string] ??= inner.message;
    return out;
  }
};

describe("password minimum length", () => {
  it("is 10 characters (U-UN9)", () => {
    expect(passwordMinimumLength).toBe(10);
  });
});

describe("UserLoginValidationSchema", () => {
  it("accepts an e-mail address with a password (U-UN9)", async () => {
    expect(
      await errorsOf(Login, { email: "a@test.local", password: "pw" })
    ).toEqual({});
  });

  it("requires the e-mail address and the password, with their login keys (U-UN9)", async () => {
    expect(await errorsOf(Login, { email: "", password: "" })).toEqual({
      email: "validation.page.login.emailRequiredError",
      password: "validation.page.login.passwordRequiredError",
    });
  });

  it("refuses a value that is not an e-mail address (U-UN9)", async () => {
    const errors = await errorsOf(Login, {
      email: "not-an-email",
      password: "pw",
    });
    expect(Object.keys(errors)).toEqual(["email"]);
  });

  it("refuses an address without a top-level domain, with the e-mail message", async () => {
    expect(await errorsOf(Login, { email: "a@host", password: "pw" })).toEqual({
      email: { key: "validation.string.email", values: { path: "email" } },
    });
  });
});

describe("PasswordRequestValidationSchema", () => {
  it("accepts an e-mail address (U-UN9)", async () => {
    expect(await errorsOf(PasswordRequest, { email: "a@test.local" })).toEqual(
      {}
    );
  });

  it("requires the e-mail address with its key and refuses an invalid one (U-UN9)", async () => {
    expect(await errorsOf(PasswordRequest, { email: "" })).toEqual({
      email: "validation.page.passwordrequest.emailRequiredError",
    });
    expect(
      Object.keys(await errorsOf(PasswordRequest, { email: "nope" }))
    ).toEqual(["email"]);
  });
});

describe("UserSignupValidationSchema", () => {
  const valid = () => ({
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@test.local",
    password: password(),
    confirmPassword: password(),
    acceptedTerms: true,
  });

  it("accepts a complete signup (U-UN9)", async () => {
    expect(await errorsOf(Signup, valid())).toEqual({});
  });

  it("requires each field with its register key (U-UN9)", async () => {
    const errors = await errorsOf(Signup, {
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      confirmPassword: "",
      acceptedTerms: true,
    });
    expect(errors).toMatchObject({
      firstName: "validation.page.register.firstNameRequiredError",
      lastName: "validation.page.register.lastNameRequiredError",
      email: "validation.page.register.emailRequiredError",
      password: "validation.page.register.passwordRequiredError",
      confirmPassword: "validation.page.register.pleaseConfirmYourPassword",
    });
  });

  it("refuses a password one character shorter than the minimum and accepts one of exactly the minimum (U-UN9)", async () => {
    const short = "x".repeat(passwordMinimumLength - 1);
    const errors = await errorsOf(Signup, {
      ...valid(),
      password: short,
      confirmPassword: short,
    });
    expect(Object.keys(errors)).toEqual(["password"]);
    expect(
      await errorsOf(Signup, {
        ...valid(),
        password: password(),
        confirmPassword: password(),
      })
    ).toEqual({});
  });

  it("refuses a confirmation that differs from the password, with the do-not-match key (U-UN9)", async () => {
    const errors = await errorsOf(Signup, {
      ...valid(),
      confirmPassword: `${password()}y`,
    });
    expect(errors).toEqual({
      confirmPassword: "validation.page.passwordreset.passwordDoNotMatch",
    });
  });

  it("refuses unaccepted terms, with the terms key (U-UN9)", async () => {
    expect(
      await errorsOf(Signup, { ...valid(), acceptedTerms: false })
    ).toEqual({
      acceptedTerms: "validation.page.register.acceptedTermsRequiredError",
    });
  });

  it("refuses an invalid e-mail address (U-UN9)", async () => {
    expect(
      Object.keys(await errorsOf(Signup, { ...valid(), email: "nope" }))
    ).toEqual(["email"]);
  });
});

describe("PasswordResetValidationSchema", () => {
  it("accepts a new password with a matching confirmation (U-UN9)", async () => {
    expect(
      await errorsOf(PasswordReset, {
        newPassword: password(),
        confirmPassword: password(),
      })
    ).toEqual({});
  });

  it("requires both fields with their keys (U-UN9)", async () => {
    expect(
      await errorsOf(PasswordReset, { newPassword: "", confirmPassword: "" })
    ).toEqual({
      newPassword: "validation.page.passwordreset.pleaseProvideYourNewPassword",
      confirmPassword:
        "validation.page.passwordreset.pleaseConfirmYourNewPassword",
    });
  });

  it("refuses a new password shorter than the minimum (U-UN9)", async () => {
    const short = "x".repeat(passwordMinimumLength - 1);
    expect(
      Object.keys(
        await errorsOf(PasswordReset, {
          newPassword: short,
          confirmPassword: short,
        })
      )
    ).toEqual(["newPassword"]);
  });

  it("refuses a confirmation that differs from the new password (U-UN9)", async () => {
    expect(
      await errorsOf(PasswordReset, {
        newPassword: password(),
        confirmPassword: `other-${password()}`,
      })
    ).toEqual({
      confirmPassword: "validation.page.passwordreset.passwordDoNotMatch",
    });
  });
});

describe("UserProfileUpdateValidationSchema", () => {
  it("accepts names with an e-mail address (U-UN9)", async () => {
    expect(
      await errorsOf(ProfileUpdate, {
        firstName: "Ada",
        lastName: "L",
        email: "a@test.local",
      })
    ).toEqual({});
  });

  it("requires the names and the e-mail address with the register keys (U-UN9)", async () => {
    expect(
      await errorsOf(ProfileUpdate, { firstName: "", lastName: "", email: "" })
    ).toEqual({
      firstName: "validation.page.register.firstNameRequiredError",
      lastName: "validation.page.register.lastNameRequiredError",
      email: "validation.page.register.emailRequiredError",
    });
  });

  it("refuses an invalid e-mail address (U-UN9)", async () => {
    expect(
      Object.keys(
        await errorsOf(ProfileUpdate, {
          firstName: "Ada",
          lastName: "L",
          email: "nope",
        })
      )
    ).toEqual(["email"]);
  });
});

describe("Users module schemas", () => {
  const update = () => ({
    firstName: "Ada",
    lastName: "L",
    email: "a@test.local",
    role: "editor",
  });

  it("the update schema accepts a user with or without the two owner flags (U-UN9)", async () => {
    expect(await errorsOf(UsersUpdate, update())).toEqual({});
    expect(
      await errorsOf(UsersUpdate, {
        ...update(),
        ownsEventImports: true,
        ownsContentOnDelete: false,
      })
    ).toEqual({});
  });

  it("the update schema requires names, e-mail address and role (U-UN9)", async () => {
    expect(
      Object.keys(
        await errorsOf(UsersUpdate, {
          firstName: "",
          lastName: "",
          email: "",
          role: "",
        })
      ).sort()
    ).toEqual(["email", "firstName", "lastName", "role"]);
  });

  it("the update schema refuses an invalid e-mail address and asks for no password (U-UN9)", async () => {
    expect(
      Object.keys(await errorsOf(UsersUpdate, { ...update(), email: "nope" }))
    ).toEqual(["email"]);
    expect(UsersUpdate.fields).not.toHaveProperty("password");
  });

  it("the create schema is the update schema plus a password and its confirmation (U-UN9)", async () => {
    expect(Object.keys(UsersCreate.fields).sort()).toEqual(
      [...Object.keys(UsersUpdate.fields), "password", "confirmPassword"].sort()
    );
    expect(
      await errorsOf(UsersCreate, {
        ...update(),
        password: password(),
        confirmPassword: password(),
      })
    ).toEqual({});
  });

  it("the create schema requires the password and refuses one shorter than the minimum (U-UN9)", async () => {
    expect(
      Object.keys(
        await errorsOf(UsersCreate, {
          ...update(),
          password: "",
          confirmPassword: "",
        })
      ).sort()
    ).toEqual(["confirmPassword", "password"]);
    const short = "x".repeat(passwordMinimumLength - 1);
    expect(
      Object.keys(
        await errorsOf(UsersCreate, {
          ...update(),
          password: short,
          confirmPassword: short,
        })
      )
    ).toEqual(["password"]);
  });

  it("the create schema refuses a differing confirmation, with its key (U-UN9)", async () => {
    expect(
      await errorsOf(UsersCreate, {
        ...update(),
        password: password(),
        confirmPassword: `${password()}y`,
      })
    ).toEqual({
      confirmPassword: "module.users.forms.create.field.confirmPasswordNoMatch",
    });
  });

  it("the create schema still requires the update fields (U-UN9)", async () => {
    const errors = await errorsOf(UsersCreate, {
      firstName: "",
      lastName: "",
      email: "",
      role: "",
      password: password(),
      confirmPassword: password(),
    });
    expect(Object.keys(errors).sort()).toEqual([
      "email",
      "firstName",
      "lastName",
      "role",
    ]);
  });
});

describe("yupIsFieldRequired", () => {
  it("is true for a field with a plain required rule (U-UN10)", () => {
    expect(yupIsFieldRequired("email", Login)).toBe(true);
    expect(yupIsFieldRequired("firstName", UsersUpdate)).toBe(true);
    expect(yupIsFieldRequired("password", UsersCreate)).toBe(true);
  });

  it("is false for an optional field (U-UN10)", () => {
    expect(yupIsFieldRequired("ownsEventImports", UsersUpdate)).toBe(false);
    expect(yupIsFieldRequired("ownsContentOnDelete", UsersUpdate)).toBe(false);
  });

  it("is false for a key the schema does not have and for a missing schema (U-UN10)", () => {
    expect(yupIsFieldRequired("noSuchField", Login)).toBe(false);
    expect(yupIsFieldRequired("email", undefined)).toBe(false);
  });
});
