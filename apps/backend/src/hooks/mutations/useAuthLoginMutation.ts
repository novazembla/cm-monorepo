import { authLoginMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";
import { useAuthentication, useConfig } from "~/hooks";
import { authentication } from "~/services";
import type { Token } from "~/services/authentication";
import {
  LOCK_WAIT_LIMIT_MS,
  publish,
  withRefreshLock,
} from "~/services/sessionShare";

type AuthLoginResult = {
  authLogin?: {
    tokens?: { access?: Token; preview?: Token; refresh?: Token };
  };
};

export const useAuthLoginMutation = () => {
  const config = useConfig();
  const [, { login, logout }] = useAuthentication();

  const [mutation, mutationResults] = useMutation<AuthLoginResult>(
    authLoginMutationGQL,
    {
      onCompleted: (data) => {
        if (
          data?.authLogin?.tokens?.access &&
          data?.authLogin?.tokens?.preview &&
          data?.authLogin?.tokens?.refresh
        ) {
          const payload = authentication.getTokenPayload(
            data.authLogin.tokens.access
          );
          const payloadPreview = authentication.getTokenPayload(
            data.authLogin.tokens.preview
          );
          if (payload && payloadPreview) {
            authentication.setAuthToken(data.authLogin.tokens.access);
            authentication.setPreviewToken(data.authLogin.tokens.preview);
            authentication.setRefreshCookie(data.authLogin.tokens.refresh);
            // the tokens are stored; the user data follows without holding up the login
            void login(payload.user);
            publish("login");
          }
        }
      },
    }
  );

  // full login function
  const execute = async (email: string, password: string) => {
    await logout();

    // a refresh of another tab in flight would answer after the login and replace its refresh cookie
    return withRefreshLock(
      () =>
        mutation({
          variables: {
            scope: config.scope,
            email,
            password,
          },
        }),
      { maxWaitMs: LOCK_WAIT_LIMIT_MS }
    ).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
