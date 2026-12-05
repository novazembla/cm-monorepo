import { authRequestEmailVerificationEmailMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

import { useConfig } from "~/hooks";

export const useAuthRequestEmailVerificationEmail = () => {
  const config = useConfig();
  const [mutation, mutationResults] = useMutation<unknown>(
    authRequestEmailVerificationEmailMutationGQL
  );

  const execute = (userId: number) => {
    return mutation({
      variables: {
        scope: config.scope,
        userId,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
