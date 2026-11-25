import { string, bool, object } from "yup";

import { passwordConfirmationRule, passwordRule } from "./rules";

export const UserSignupValidationSchema = object().shape({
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
  password: passwordRule(
    // t("validation.page.register.passwordRequiredError", "Please enter your password")
    "validation.page.register.passwordRequiredError"
  ),
  confirmPassword: passwordConfirmationRule("password", {
    // t("validation.page.register.pleaseConfirmYourPassword", "Please confirm your password")
    required: "validation.page.register.pleaseConfirmYourPassword",
    // t("validation.page.passwordreset.passwordDoNotMatch", "The passwords do not match")
    mismatch: "validation.page.passwordreset.passwordDoNotMatch",
  }),
  acceptedTerms: bool().oneOf(
    [true],
    // t("validation.page.register.acceptedTermsRequiredError", "Please accept our terms & conditions")
    "validation.page.register.acceptedTermsRequiredError"
  ),
});

export default UserSignupValidationSchema;
