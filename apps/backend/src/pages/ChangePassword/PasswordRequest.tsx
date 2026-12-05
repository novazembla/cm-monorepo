import { useState } from "react";
import type * as yup from "yup";
import { useForm, FormProvider } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { Link as RouterLink } from "react-router";

import {
  PasswordRequestValidationSchema,
  yupIsFieldRequired,
} from "~/validation";

import { useTranslation } from "react-i18next";

import {
  TextErrorMessage,
  FieldInput,
  FieldRow,
  FormScrollInvalidIntoView,
} from "~/components/forms";

import { useAuthPasswordRequestMutation } from "~/hooks/mutations";

import {
  Heading,
  Text,
  Button,
  Flex,
  Box,
  Link,
  Separator,
} from "@chakra-ui/react";

import {
  AuthenticationPage,
  AuthenticationFormContainer,
} from "~/components/ui";

export const PasswordRequest = () => {
  const [firstMutation, firstMutationResponse] =
    useAuthPasswordRequestMutation();
  const [hasFormError, setHasFormError] = useState(false);
  const [isFormSubmitted, setIsFormSubmitted] = useState(false);

  const { t } = useTranslation();

  const formMethods = useForm<
    yup.InferType<typeof PasswordRequestValidationSchema>
  >({
    mode: "onTouched",
    resolver: yupResolver(PasswordRequestValidationSchema),
  });
  const {
    handleSubmit,
    formState: { isSubmitting },
  } = formMethods;

  const onSubmit = async (
    data: yup.InferType<typeof PasswordRequestValidationSchema>
  ) => {
    setHasFormError(false);
    try {
      const { errors } = await firstMutation(data.email);
      if (!errors) {
        setIsFormSubmitted(true);
      } else {
        setHasFormError(true);
      }
    } catch (err) {
      setHasFormError(true);
    }
  };

  if (isFormSubmitted && !firstMutationResponse.error && !hasFormError)
    return (
      <AuthenticationPage>
        <AuthenticationFormContainer>
          <Box mb="6">
            <Heading as="h2" mb="2">
              {t("page.passwordrequest.thankyou", "Thank you!")}
            </Heading>
          </Box>
          <Text>
            {t(
              "page.passwordrequest.requestInYourEmail",
              "If this email address is registered, we have sent a link to reset the password to it. Please check your inbox and click the link."
            )}
          </Text>
        </AuthenticationFormContainer>
      </AuthenticationPage>
    );

  //
  return (
    <AuthenticationPage>
      <AuthenticationFormContainer>
        <Box mb="6">
          <Heading as="h2" mb="2">
            {t("page.passwordrequest.title", "Forgot your password?")}
          </Heading>
          <Text>
            {t(
              "page.passwordrequest.info",
              "Enter your registered email to request a password reset link via email."
            )}
          </Text>
        </Box>
        <Separator />
        <FormProvider {...formMethods}>
          <FormScrollInvalidIntoView />
          <form noValidate onSubmit={handleSubmit(onSubmit)}>
            <fieldset>
              {hasFormError && (
                //  t("page.passwordrequest.error", "The reset request has failed. Please try again.")
                <TextErrorMessage error="page.passwordrequest.error" />
              )}

              <FieldRow>
                <FieldInput
                  name="email"
                  id="email"
                  type="email"
                  label={t(
                    "page.passwordrequest.form_field_email_label",
                    "Email Address"
                  )}
                  isRequired={yupIsFieldRequired(
                    "email",
                    PasswordRequestValidationSchema
                  )}
                  settings={{
                    placeholder: t(
                      "page.passwordrequest.form_field_email_placeholder",
                      "Please enter your email address"
                    ),
                  }}
                />
              </FieldRow>
              <Separator />
              <FieldRow>
                <Flex justify="space-between" alignItems="center" w="100%">
                  <Link asChild>
                    <RouterLink to="/login">
                      {t("page.passwordrequest.back_to_login", "Back to login")}
                    </RouterLink>
                  </Link>
                  <Button
                    loading={isSubmitting}
                    type="submit"
                    colorPalette="wine"
                  >
                    {t(
                      "page.passwordrequest.form_button_submit",
                      "Request reset link"
                    )}
                  </Button>
                </Flex>
              </FieldRow>
            </fieldset>
          </form>
        </FormProvider>
      </AuthenticationFormContainer>
    </AuthenticationPage>
  );
};
