import { authLoginMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";
import { useAuthentication, useConfig } from "~/hooks";
import { authentication } from "~/services";

export const useAuthLoginMutation = () => {
  const config = useConfig();
  const [, { login, logout }] = useAuthentication();

  const [mutation, mutationResults] = useMutation<any>(authLoginMutationGQL, {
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
          login(payload.user);
        }
      }
    },
  });

  // full login function
  const execute = async (email: string, password: string) => {
    await logout();

    return mutation({
      variables: {
        scope: config.scope,
        email,
        password,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
