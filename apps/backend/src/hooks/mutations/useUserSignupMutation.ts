import { userSignupMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";
import { useAuthentication } from "..";
import { authentication } from "~/services";
import type { Token } from "~/services/authentication";
import {
  LOCK_WAIT_LIMIT_MS,
  publish,
  withRefreshLock,
} from "~/services/sessionShare";

import { useConfig } from "~/hooks";

type UserSignupResult = {
  userSignup?: { tokens?: { access?: Token; refresh?: Token } };
};

export const useUserSignupMutation = () => {
  const config = useConfig();
  const [appUser, { login }] = useAuthentication();

  const [mutation, mutationResults] = useMutation<UserSignupResult>(
    userSignupMutationGQL,
    {
      onCompleted: (data) => {
        const tokens = data?.userSignup?.tokens;
        // the signup answer carries no preview token: the first refresh brings one
        if (tokens?.access && tokens?.refresh) {
          const payload = authentication.getTokenPayload(tokens.access);

          if (payload) {
            authentication.setAuthToken(tokens.access);
            authentication.setRefreshCookie(tokens.refresh);
            login(payload.user);
            publish("login");
          }
        }
      },
    }
  );

  const execute = (data: Record<string, unknown>) => {
    if (appUser) throw Error("You're already logged in");

    // a refresh of another tab in flight would answer after the signup and replace its refresh cookie
    return withRefreshLock(
      () =>
        mutation({
          variables: {
            scope: config.scope,
            ...data,
          },
        }),
      { maxWaitMs: LOCK_WAIT_LIMIT_MS }
    ).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
