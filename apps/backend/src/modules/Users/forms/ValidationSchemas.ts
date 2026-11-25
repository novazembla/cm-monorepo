import { string, object, boolean } from "yup";

import { passwordConfirmationRule, passwordRule } from "~/validation/rules";

export const ModuleUsersUpdateSchema = object().shape({
  firstName: string().required(
    // t("validation.page.register.firstNameRequiredError", "Please enter your first name")
    "validation.page.register.firstNameRequiredError"
  ),
  lastName: string().required(
    // t("validation.page.register.lastNameRequiredError", "Please enter your last name")
    "validation.page.register.lastNameRequiredError"
  ),
  email: string()
    .required(
      // t("validation.page.register.emailRequiredError", "Please enter your email address")
      "validation.page.register.emailRequiredError"
    )
    .email(),
  role: string().required(),
  ownsEventImports: boolean(),
  ownsContentOnDelete: boolean(),
});

export const ModuleUsersCreateSchema = ModuleUsersUpdateSchema.concat(
  object().shape({
    password: passwordRule(
      // t("validation.page.register.passwordRequiredError", "Please enter your password")
      "validation.page.register.passwordRequiredError"
    ),
    confirmPassword: passwordConfirmationRule("password", {
      // t("validation.page.register.pleaseConfirmYourPassword", "Please confirm your password")
      required: "validation.page.register.pleaseConfirmYourPassword",
      // t("module.users.forms.create.field.confirmPasswordNoMatch", "The passwords do not match")
      mismatch: "module.users.forms.create.field.confirmPasswordNoMatch",
    }),
  })
);
