import { authPasswordRequestMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

import { useConfig } from "~/hooks";

export const useAuthPasswordRequestMutation = () => {
  const config = useConfig();
  const [mutation, mutationResults] = useMutation<unknown>(
    authPasswordRequestMutationGQL
  );

  const execute = (email: string) => {
    return mutation({
      variables: {
        scope: config.scope,
        email,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
