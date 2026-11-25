import { object } from "yup";

import { passwordConfirmationRule, passwordRule } from "./rules";

export const PasswordResetValidationSchema = object().shape({
  newPassword: passwordRule(
    // t("validation.page.passwordreset.pleaseProvideYourNewPassword", "Please enter your new password")
    "validation.page.passwordreset.pleaseProvideYourNewPassword"
  ),
  confirmPassword: passwordConfirmationRule("newPassword", {
    // t("validation.page.passwordreset.pleaseConfirmYourNewPassword", "Please confirm your new password")
    required: "validation.page.passwordreset.pleaseConfirmYourNewPassword",
    // t("validation.page.passwordreset.passwordDoNotMatch", "The passwords do not match")
    mismatch: "validation.page.passwordreset.passwordDoNotMatch",
  }),
});

export default PasswordResetValidationSchema;
